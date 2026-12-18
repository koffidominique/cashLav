import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '../../config/database.js';
import { ensureCashSchema } from './cash-schema.js';
import { CashError, isPaidStatus, toInt } from './cash-errors.js';
import {
  applySessionAggregates,
  computeSessionAggregates,
  insertLedgerEntry,
  newLedgerKey,
  runIdempotent,
  paymentCommandHash,
} from './cash-core.js';
import type { CashLedgerEntry, CashPaymentCommand, CashPaymentResult } from './cash-types.js';

const WRITE_ENDPOINT = 'cash.write';

export class CashPaymentService {
  constructor(private readonly db: Database) {}

  async payment(command: CashPaymentCommand): Promise<CashPaymentResult> {
    await ensureCashSchema(this.db);
    const requestHash = paymentCommandHash(command);
    return this.db.transaction(async (tx) => {
      return runIdempotent(
        tx,
        {
          key: command.idempotencyKey,
          tenantId: command.tenantId,
          endpoint: WRITE_ENDPOINT,
          requestHash,
          status: 200,
        },
        async () => {
          const session = await tx.execute(sql`
            SELECT * FROM cash_sessions
             WHERE tenant_id = ${command.tenantId}
               AND station_id = ${command.stationId}
               AND UPPER(status) NOT IN ('CLOTUREE', 'CLOSED', 'FERMEE', 'FERMÉE')
             ORDER BY opened_at DESC
             LIMIT 1
             FOR UPDATE
          `);
          const sessionRow = session.rows[0] as Record<string, unknown> | undefined;
          if (!sessionRow) {
            throw new CashError(409, 'CASH_SESSION_CLOSED', 'Aucune session de caisse ouverte pour cette station');
          }

          const ticketResult = await tx.execute(sql`
            SELECT * FROM wash_tickets
             WHERE id = ${command.ticketId}
               AND tenant_id = ${command.tenantId}
               AND station_id = ${command.stationId}
             FOR UPDATE
          `);
          const ticket = ticketResult.rows[0] as Record<string, unknown> | undefined;
          if (!ticket) {
            throw new CashError(404, 'TICKET_NOT_FOUND', 'Ticket introuvable pour cette station');
          }
          if (String(ticket.status) === 'ANNULE') {
            throw new CashError(409, 'TICKET_CANCELLED', 'Ticket annulé : paiement impossible');
          }
          if (isPaidStatus(String(ticket.status))) {
            throw new CashError(409, 'TICKET_ALREADY_PAID', 'Ticket déjà payé');
          }

          if (String(ticket.status) !== 'PRET_A_ENCAISSER') {
            throw new CashError(409, 'TICKET_NOT_READY', 'Ticket non prêt à être encaissé');
          }

          const total = toInt(ticket.total_fcfa);
          const cashReceived = command.cashReceivedFCFA;
          if (cashReceived < total) {
            throw new CashError(400, 'INSUFFICIENT_CASH', 'Le montant reçu est inférieur au total du ticket');
          }
          const change = cashReceived - total;

          const packageResult = await tx.execute(sql`
            SELECT commission_rate FROM service_packages WHERE id = ${ticket.package_id} LIMIT 1
          `);
          const commissionRate = Number((packageResult.rows[0] as Record<string, unknown> | undefined)?.commission_rate ?? 0);
          const commission = Math.round((total * (Number.isFinite(commissionRate) ? commissionRate : 0)) / 100);

          const ledgerKey = command.idempotencyKey
            ? newLedgerKey(command.idempotencyKey, 'payment')
            : randomUUID();
          const hasCashMovement = total > 0 || cashReceived > 0;
          const ledgerType: CashLedgerEntry['entryType'] = total > 0 ? 'PAYMENT_IN' : 'COMPENSATION_ADJUSTMENT';
          const ledgerId = hasCashMovement
            ? await insertLedgerEntry(tx, {
                tenantId: command.tenantId,
                stationId: command.stationId,
                sessionId: String(sessionRow.id),
                ticketId: String(ticket.id),
                entryType: ledgerType,
                direction: 'IN',
                amountFCFA: total > 0 ? total : cashReceived,
                cashReceivedFCFA: cashReceived,
                changeReturnedFCFA: change,
                reason: `Encaissement espèces – ${String(ticket.ticket_number ?? ticket.id)}`,
                idempotencyKey: ledgerKey,
                operatorName: command.operatorName,
              })
            : randomUUID();

          const updatedTicket = await tx.execute(sql`
            UPDATE wash_tickets
               SET status = 'PAYE_ESPECES',
                   cash_received_fcfa = ${cashReceived},
                   change_returned_fcfa = ${change},
                   washer_commission_fcfa = ${commission},
                   paid_at = NOW()
             WHERE id = ${ticket.id}
             RETURNING ticket_number, paid_at
          `);
          const updated = updatedTicket.rows[0] as Record<string, unknown> | undefined;

          if (ticket.bay_id) {
            await tx.execute(sql`
              UPDATE wash_bays
                 SET status = 'LIBRE', current_ticket_id = NULL
               WHERE id = ${ticket.bay_id}
                 AND current_ticket_id = ${ticket.id}
            `);
          }

          // CRM parity with Express: count the paid visit on the customer row
          // keyed by license plate; a missing row is a no-op, never a create.
          if (ticket.license_plate) {
            await tx.execute(sql`
              UPDATE customers_loyalty
                 SET wash_count = wash_count + 1,
                     total_spent_fcfa = total_spent_fcfa + ${total},
                     last_visit_at = NOW(),
                     client_name = COALESCE(client_name, ${ticket.client_name ?? null}),
                     client_phone = COALESCE(client_phone, ${ticket.client_phone ?? null}),
                     vehicle_model = COALESCE(vehicle_model, ${ticket.vehicle_model ?? null}),
                     category = COALESCE(category, ${ticket.category ?? null})
               WHERE tenant_id = ${command.tenantId}
                 AND UPPER(license_plate) = UPPER(${String(ticket.license_plate)})
            `);
          }

          const aggregates = await computeSessionAggregates(tx, String(sessionRow.id));
          await applySessionAggregates(tx, String(sessionRow.id), aggregates);

          return {
            ok: true,
            ticketId: String(ticket.id),
            ticketNumber: String(updated?.ticket_number ?? ticket.ticket_number ?? ''),
            totalFCFA: total,
            cashReceivedFCFA: cashReceived,
            changeReturnedFCFA: change,
            sessionId: String(sessionRow.id),
            paidAt: new Date((updated?.paid_at as string | Date) ?? new Date()).toISOString(),
            commissionFCFA: commission,
            ledgerEntryId: ledgerId,
          };
        },
      );
    });
  }
}