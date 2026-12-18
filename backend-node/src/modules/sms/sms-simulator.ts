import { randomUUID } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';

interface Executor { execute(query: SQL): PromiseLike<{ rows: Record<string, unknown>[] }>; }

export type SmsTriggerType = 'AUTO_VEHICLE_READY' | 'MANUAL_RESEND' | 'GATEWAY_TEST';

export interface SmsSendInput {
  tenantId: string;
  stationId: string;
  triggeredBy: string;
  triggerType: SmsTriggerType;
  ticket?: Record<string, unknown> | undefined;
  recipientPhone?: string | undefined;
  clientName?: string | undefined;
  customMessage?: string | undefined;
}

export interface SimulatedSmsLog {
  id: string; tenantId: string; stationId: string; ticketId?: string; ticketNumber?: string;
  licensePlate?: string; clientName: string; recipientPhone: string; carrierLabel: string;
  provider: string; senderId: string; messageBody: string; triggerType: SmsTriggerType;
  status: 'DELIVERED' | 'FAILED'; gatewayMessageId: string; deliveryReceiptCode: string;
  latencyMs: number; costFCFA: number; errorReason?: string; triggeredBy: string; createdAt: string;
}

export async function loadSmsConfig(tx: Executor, tenantId: string): Promise<Record<string, unknown> | undefined> {
  const rows = await tx.execute(sql`SELECT * FROM sms_gateway_configs WHERE tenant_id = ${tenantId} FOR SHARE`);
  return rows.rows[0];
}

function detectCarrier(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.includes('07')) return 'Orange CI';
  if (digits.includes('05')) return 'MTN CI';
  if (digits.includes('01')) return 'Moov Africa CI';
  return 'Réseau CI';
}

function fill(template: string, ticket: Record<string, unknown> | undefined, stationName: string, clientName: string): string {
  const values: Record<string, string> = {
    '{client}': clientName,
    '{modele}': String(ticket?.vehicle_model ?? 'Véhicule'),
    '{plaque}': String(ticket?.license_plate ?? ''),
    '{station}': stationName,
    '{ticket}': String(ticket?.ticket_number ?? 'TEST'),
    '{montant}': String(ticket?.total_fcfa ?? 0),
  };
  return Object.entries(values).reduce((text, [token, value]) => text.split(token).join(value), template);
}

/**
 * Local SMS simulation (no real gateway call), mirroring the historical
 * Express behaviour: delivery may fail by configured rate, but the failure is
 * recorded in `sms_message_logs` and never blocks the business transition.
 */
export async function insertSimulatedSms(tx: Executor, input: SmsSendInput, cfg: Record<string, unknown>): Promise<SimulatedSmsLog> {
  const ticket = input.ticket;
  const station = await tx.execute(sql`SELECT name FROM stations WHERE id = ${input.stationId} AND tenant_id = ${input.tenantId}`);
  const clientName = input.clientName || String(ticket?.client_name ?? '') || 'Client';
  const recipientPhone = input.recipientPhone || String(ticket?.client_phone ?? '');
  if (!recipientPhone) throw new Error('RECIPIENT_REQUIRED');
  const messageBody = input.customMessage || fill(String(cfg.template_text ?? ''), ticket, String(station.rows[0]?.name ?? 'Station'), clientName);
  const failed = Math.random() * 100 < Number(cfg.simulate_failure_rate_percent ?? 0);
  const id = randomUUID();
  const latencyMs = 140 + Math.floor(Math.random() * 120);
  const createdAt = new Date().toISOString();
  await tx.execute(sql`INSERT INTO sms_message_logs
    (id, tenant_id, station_id, ticket_id, ticket_number, license_plate, client_name, recipient_phone,
     carrier_label, provider, sender_id, message_body, trigger_type, status, gateway_message_id,
     delivery_receipt_code, latency_ms, cost_fcfa, error_reason, triggered_by, created_at)
    VALUES (${id}, ${input.tenantId}, ${input.stationId}, ${ticket?.id ?? null}, ${ticket?.ticket_number ?? null},
      ${ticket?.license_plate ?? null}, ${clientName}, ${recipientPhone}, ${detectCarrier(recipientPhone)},
      ${String(cfg.provider ?? 'ORANGE_CI_SMS')}, ${String(cfg.sender_id ?? 'IVOIREWASH')}, ${messageBody},
      ${input.triggerType}, ${failed ? 'FAILED' : 'DELIVERED'}, ${`gw-${Date.now()}`},
      ${failed ? 'UNDELIV' : 'DELIVRD'}, ${latencyMs}, ${Number(cfg.cost_per_sms_fcfa ?? 0)},
      ${failed ? 'Échec simulé passerelle' : null}, ${input.triggeredBy}, ${createdAt})`);
  const log: SimulatedSmsLog = {
    id, tenantId: input.tenantId, stationId: input.stationId, clientName, recipientPhone,
    carrierLabel: detectCarrier(recipientPhone), provider: String(cfg.provider ?? 'ORANGE_CI_SMS'),
    senderId: String(cfg.sender_id ?? 'IVOIREWASH'), messageBody, triggerType: input.triggerType,
    status: failed ? 'FAILED' : 'DELIVERED', gatewayMessageId: `gw-${Date.now()}`,
    deliveryReceiptCode: failed ? 'UNDELIV' : 'DELIVRD', latencyMs, costFCFA: Number(cfg.cost_per_sms_fcfa ?? 0),
    triggeredBy: input.triggeredBy, createdAt,
  };
  if (failed) log.errorReason = 'Échec simulé passerelle';
  if (ticket?.id) log.ticketId = String(ticket.id);
  if (ticket?.ticket_number) log.ticketNumber = String(ticket.ticket_number);
  if (ticket?.license_plate) log.licensePlate = String(ticket.license_plate);
  return log;
}
