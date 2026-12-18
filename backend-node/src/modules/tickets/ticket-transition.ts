import { sql } from 'drizzle-orm';
import type { Database } from '../../config/database.js';
import { reserveConsumables, consumeReserved } from './ticket-inventory.js';
import { occupyWasher, reserveWasher } from './ticket-washer.js';
import { insertSimulatedSms, loadSmsConfig, type SimulatedSmsLog } from '../sms/sms-simulator.js';

export type Transition = { tenantId: string; stationId: string; ticketId: string;
  status: 'EN_LAVAGE' | 'FINITION' | 'PRET_A_ENCAISSER' | 'ANNULE';
  bayId?: string | undefined; washerId?: string | undefined; cancelReason?: string | undefined };
export class TransitionError extends Error {
  constructor(public statusCode: number, public code: string, message: string) { super(message); }
}
const conflict = (code: string, message: string): never => { throw new TransitionError(409, code, message); };

type Tx = { execute: (query: ReturnType<typeof sql>) => PromiseLike<{ rows: Record<string, unknown>[] }> };

/** Emits the automatic "vehicle ready" SMS once per ticket, like the legacy UI promised. */
async function autoReadySms(tx: Tx, command: Transition, ticket: Record<string, unknown>): Promise<SimulatedSmsLog | null> {
  const cfg = await loadSmsConfig(tx, command.tenantId);
  if (!cfg || cfg.enabled !== true || !ticket.client_phone) return null;
  const prior = await tx.execute(sql`SELECT 1 FROM sms_message_logs
    WHERE ticket_id = ${command.ticketId} AND trigger_type = 'AUTO_VEHICLE_READY' LIMIT 1`);
  if (prior.rows.length) return null;
  return insertSimulatedSms(tx, {
    tenantId: command.tenantId, stationId: command.stationId, triggeredBy: 'system',
    triggerType: 'AUTO_VEHICLE_READY', ticket,
  }, cfg);
}

async function cancelTicket(tx: Tx, command: Transition, ticket: Record<string, unknown>): Promise<{ ticketId: string; status: 'ANNULE'; smsLog: null }> {
  if (!['EN_ATTENTE', 'EN_LAVAGE', 'FINITION', 'PRET_A_ENCAISSER'].includes(String(ticket.status))) {
    conflict('TRANSITION_CONFLICT', 'Seul un ticket non encaissé peut être annulé');
  }
  if (ticket.bay_id) {
    await tx.execute(sql`UPDATE wash_bays SET status = 'LIBRE', current_ticket_id = NULL, updated_at = now()
      WHERE id = ${ticket.bay_id} AND tenant_id = ${command.tenantId} AND station_id = ${command.stationId}
        AND current_ticket_id = ${command.ticketId}`);
  }
  if (ticket.washer_id) {
    await tx.execute(sql`UPDATE washers SET status = 'DISPONIBLE', updated_at = now()
      WHERE id = ${ticket.washer_id} AND tenant_id = ${command.tenantId} AND station_id = ${command.stationId}
        AND status = 'EN_POSTE'
        AND NOT EXISTS (SELECT 1 FROM wash_tickets WHERE washer_id = ${ticket.washer_id}
          AND id <> ${command.ticketId} AND status IN ('EN_LAVAGE', 'FINITION'))`);
  }
  await tx.execute(sql`UPDATE wash_tickets SET status = 'ANNULE', cancel_reason = ${command.cancelReason ?? null}
    WHERE id = ${command.ticketId}`);
  return { ticketId: command.ticketId, status: 'ANNULE', smsLog: null };
}

export class TicketTransitionService {
  constructor(private readonly db: Database) {}
  async updateBay(tenant: string, station: string, bayId: string, status: 'LIBRE' | 'MAINTENANCE') {
    return this.db.transaction(async tx => {
      const rows = await tx.execute(sql`SELECT status, current_ticket_id FROM wash_bays WHERE id::text = ${bayId}
        AND tenant_id = ${tenant} AND station_id = ${station} FOR UPDATE`);
      const bay = rows.rows[0];
      if (!bay) throw new TransitionError(404, 'BAY_NOT_FOUND', 'Baie introuvable');
      if (bay.current_ticket_id || !['LIBRE', 'MAINTENANCE'].includes(String(bay.status))) {
        conflict('BAY_UNAVAILABLE', 'Une baie occupée ne peut pas changer de mode');
      }
      if (bay.status !== status) await tx.execute(sql`UPDATE wash_bays SET status = ${status}, updated_at = now()
        WHERE id::text = ${bayId} AND tenant_id = ${tenant} AND station_id = ${station}`);
      return { bayId, status };
    });
  }
  async transition(command: Transition): Promise<{ ticketId: string; status: string; smsLog?: SimulatedSmsLog | null }> {
    return this.db.transaction(async tx => {
      const { tenantId: tenant, stationId: station, ticketId, status } = command;
      const selected = await tx.execute(sql`SELECT * FROM wash_tickets WHERE id::text = ${ticketId}
        AND tenant_id = ${tenant} AND station_id = ${station} FOR UPDATE`);
      const ticket = selected.rows[0];
      if (!ticket) throw new TransitionError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable');
      if (ticket.status === status) {
        if ((command.bayId && command.bayId !== ticket.bay_id) || (command.washerId && command.washerId !== ticket.washer_id)) {
          conflict('TRANSITION_CONFLICT', 'Affectation différente de celle déjà enregistrée');
        }
        return { ticketId, status, smsLog: null };
      }
      if (status === 'ANNULE') return cancelTicket(tx, command, ticket);
      if (status === 'EN_LAVAGE') {
        if (ticket.status !== 'EN_ATTENTE' || ticket.bay_id || ticket.washer_id || ticket.started_at || !command.bayId) {
          conflict('TRANSITION_CONFLICT', 'Ce ticket ne peut pas être démarré');
        }
        const bay = await tx.execute(sql`SELECT id FROM wash_bays WHERE id::text = ${command.bayId} AND tenant_id = ${tenant}
          AND station_id = ${station} AND status = 'LIBRE' AND current_ticket_id IS NULL FOR UPDATE`);
        if (!bay.rows.length) conflict('BAY_UNAVAILABLE', 'Baie indisponible ou hors station');
        if (command.washerId && !(await reserveWasher(tx, tenant, station, command.washerId))) {
          conflict('WASHER_UNAVAILABLE', 'Laveur indisponible ou hors station');
        }
        const pkg = await tx.execute(sql`SELECT * FROM service_packages WHERE id = ${ticket.package_id} AND tenant_id = ${tenant} FOR SHARE`);
        if (!pkg.rows[0]) conflict('PACKAGE_UNAVAILABLE', 'Forfait indisponible');
        const prior = await tx.execute(sql`SELECT id FROM inventory_consumptions WHERE ticket_id = ${ticketId} LIMIT 1`);
        if (prior.rows.length) conflict('INVENTORY_ALREADY_CONSUMED', 'Consommation déjà enregistrée pour ce ticket');
        const stock = await reserveConsumables(tx, tenant, station, pkg.rows[0]!);
        if (stock.error) conflict('INVENTORY_UNAVAILABLE', stock.error);
        await consumeReserved(tx, tenant, station, ticketId, stock.requirements);
        await tx.execute(sql`UPDATE wash_bays SET status = 'OCCUPEE', current_ticket_id = ${ticketId}, updated_at = now()
          WHERE id::text = ${command.bayId} AND tenant_id = ${tenant} AND station_id = ${station}`);
        if (command.washerId) await occupyWasher(tx, tenant, station, command.washerId);
        await tx.execute(sql`UPDATE wash_tickets SET status = 'EN_LAVAGE', bay_id = ${command.bayId},
          washer_id = ${command.washerId ?? null}, started_at = now() WHERE id = ${ticketId}`);
        return { ticketId, status };
      }
      if (command.bayId || command.washerId || !['EN_LAVAGE', 'FINITION'].includes(String(ticket.status)) || !ticket.bay_id) {
        conflict('TRANSITION_CONFLICT', 'Transition de ticket non autorisée');
      }
      if (status === 'FINITION' && ticket.status !== 'EN_LAVAGE') conflict('TRANSITION_CONFLICT', 'Transition de ticket non autorisée');
      const bay = await tx.execute(sql`SELECT id FROM wash_bays WHERE id = ${ticket.bay_id} AND tenant_id = ${tenant}
        AND station_id = ${station} AND status = 'OCCUPEE' AND current_ticket_id = ${ticketId} FOR UPDATE`);
      if (!bay.rows.length) conflict('BAY_INCONSISTENT', 'Baie et ticket incohérents');
      let smsLog: SimulatedSmsLog | null = null;
      if (status === 'PRET_A_ENCAISSER') {
        if (ticket.washer_id) {
          const washer = await tx.execute(sql`SELECT id, status FROM washers WHERE id = ${ticket.washer_id}
            AND tenant_id = ${tenant} AND station_id = ${station} FOR UPDATE`);
          if (!washer.rows.length || washer.rows[0]?.status !== 'EN_POSTE') conflict('WASHER_INCONSISTENT', 'Laveur et ticket incohérents');
          const active = await tx.execute(sql`SELECT id FROM wash_tickets WHERE tenant_id = ${tenant} AND station_id = ${station}
            AND washer_id = ${ticket.washer_id} AND id <> ${ticketId} AND status IN ('EN_LAVAGE', 'FINITION') LIMIT 1`);
          if (active.rows.length) conflict('WASHER_INCONSISTENT', 'Laveur affecté à plusieurs tickets');
          await tx.execute(sql`UPDATE washers SET status = 'DISPONIBLE', updated_at = now() WHERE id = ${ticket.washer_id}`);
        }
        await tx.execute(sql`UPDATE wash_bays SET status = 'LIBRE', current_ticket_id = NULL, updated_at = now() WHERE id = ${ticket.bay_id}`);
      }
      await tx.execute(sql`UPDATE wash_tickets SET status = ${status} WHERE id = ${ticketId}`);
      if (status === 'FINITION' || status === 'PRET_A_ENCAISSER') smsLog = await autoReadySms(tx, command, ticket);
      return { ticketId, status, smsLog };
    });
  }
}
