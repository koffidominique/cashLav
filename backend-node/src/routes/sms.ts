import { sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Container } from '../container.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';
import { insertSimulatedSms, loadSmsConfig, type SmsTriggerType } from '../modules/sms/sms-simulator.js';
import { requireCashStation, type ScopedRequest } from './cash-support.js';
import { withOrderWorkspace } from './order-workspace.js';

const providers = ['ORANGE_CI_SMS', 'MTN_CI_SMS', 'MOOV_CI_SMS', 'LAFRICAINEMOBILE_CI'] as const;

const configSchema = z.object({
  enabled: z.boolean().optional(),
  provider: z.enum(providers).optional(),
  senderId: z.string().trim().max(20).optional(),
  templateText: z.string().max(500).optional(),
  costPerSmsFCFA: z.number().int().min(0).max(100000).optional(),
  simulateFailureRatePercent: z.number().int().min(0).max(100).optional(),
}).strict();

const sendSchema = z.object({
  ticketId: z.string().uuid().optional(),
  recipientPhone: z.string().trim().max(32).optional(),
  clientName: z.string().trim().max(120).optional(),
  customMessage: z.string().max(1000).optional(),
  triggerType: z.enum(['MANUAL_RESEND', 'GATEWAY_TEST']).optional(),
}).strict();

const DEFAULT_TEMPLATE = 'Véhicule prêt chez {station}! Ticket {ticket}: {montant} FCFA';

/** PUT /api/v1/app/sms/config — tenant-wide gateway settings (local simulation). */
export function registerSmsRoutes(app: FastifyInstance, container: Container): void {
  for (const prefix of ['/api/v1/app/sms', '/api/v1/sms']) {
    app.put(`${prefix}/config`, {
      preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'settings.sms')],
    }, async (request, reply) => {
      const scoped = request as unknown as ScopedRequest;
      const parsed = configSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Configuration SMS invalide', code: 'VALIDATION_ERROR', requestId: request.id });
      if (!container.databaseAvailable) return reply.code(503).send({ error: 'Base indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
      const body = parsed.data;
      try {
        await container.db!.transaction(async (tx) => {
          const rows = await tx.execute(sql`SELECT * FROM sms_gateway_configs WHERE tenant_id = ${scoped.tenantId} FOR UPDATE`);
          const current = rows.rows[0];
          const next = {
            enabled: body.enabled ?? (current ? current.enabled === true : false),
            provider: body.provider ?? String(current?.provider ?? 'ORANGE_CI_SMS'),
            senderId: body.senderId ?? String(current?.sender_id ?? 'IVOIREWASH'),
            templateText: body.templateText ?? String(current?.template_text ?? DEFAULT_TEMPLATE),
            cost: body.costPerSmsFCFA ?? Number(current?.cost_per_sms_fcfa ?? 25),
            failRate: body.simulateFailureRatePercent ?? Number(current?.simulate_failure_rate_percent ?? 0),
          };
          if (current) {
            await tx.execute(sql`UPDATE sms_gateway_configs SET enabled = ${next.enabled}, provider = ${next.provider},
              sender_id = ${next.senderId}, template_text = ${next.templateText}, cost_per_sms_fcfa = ${next.cost},
              simulate_failure_rate_percent = ${next.failRate}, updated_at = NOW() WHERE tenant_id = ${scoped.tenantId}`);
          } else {
            await tx.execute(sql`INSERT INTO sms_gateway_configs
              (tenant_id, enabled, provider, sender_id, template_text, cost_per_sms_fcfa, simulate_failure_rate_percent, updated_at)
              VALUES (${scoped.tenantId}, ${next.enabled}, ${next.provider}, ${next.senderId}, ${next.templateText},
                ${next.cost}, ${next.failRate}, NOW())`);
          }
        });
        return reply.send(await withOrderWorkspace(container, scoped, {}));
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'SMS config update failed');
        return reply.code(503).send({ error: 'Service SMS indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
      }
    });

    app.post(`${prefix}/send`, {
      preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'settings.sms')],
    }, async (request, reply) => {
      const scoped = request as unknown as ScopedRequest;
      const parsed = sendSchema.safeParse(request.body);
      if (!parsed.success) return reply.code(400).send({ error: 'Envoi SMS invalide', code: 'VALIDATION_ERROR', requestId: request.id });
      if (!container.databaseAvailable) return reply.code(503).send({ error: 'Base indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
      const body = parsed.data;
      try {
        const smsLog = await container.db!.transaction(async (tx) => {
          const cfg = await loadSmsConfig(tx, scoped.tenantId);
          if (!cfg) throw new SmsConfigMissing();
          let ticket: Record<string, unknown> | undefined;
          let recipientPhone = body.recipientPhone;
          let clientName = body.clientName;
          if (body.ticketId) {
            const rows = await tx.execute(sql`SELECT * FROM wash_tickets WHERE id = ${body.ticketId}
              AND tenant_id = ${scoped.tenantId} AND station_id = ${scoped.stationId} FOR UPDATE`);
            ticket = rows.rows[0];
            if (!ticket) throw new TicketMissing();
            recipientPhone = recipientPhone || String(ticket.client_phone ?? '');
            clientName = clientName || String(ticket.client_name ?? '');
          }
          if (!recipientPhone) throw new RecipientMissing();
          return insertSimulatedSms(tx, {
            tenantId: scoped.tenantId, stationId: scoped.stationId, triggeredBy: request.identity?.email ?? 'system',
            triggerType: (body.triggerType ?? 'MANUAL_RESEND') as SmsTriggerType,
            ticket, recipientPhone, clientName, customMessage: body.customMessage,
          }, cfg);
        });
        return reply.send(await withOrderWorkspace(container, scoped, { smsLog }));
      } catch (error) {
        if (error instanceof SmsConfigMissing) return reply.code(409).send({ error: 'Passerelle SMS non configurée', code: 'SMS_NOT_CONFIGURED', requestId: request.id });
        if (error instanceof TicketMissing) return reply.code(404).send({ error: 'Ticket introuvable pour cette station', code: 'TICKET_NOT_FOUND', requestId: request.id });
        if (error instanceof RecipientMissing) return reply.code(400).send({ error: 'Numéro destinataire requis', code: 'RECIPIENT_REQUIRED', requestId: request.id });
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'SMS send failed');
        return reply.code(503).send({ error: 'Service SMS indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
      }
    });
  }
}

class SmsConfigMissing extends Error {}
class TicketMissing extends Error {}
class RecipientMissing extends Error {}
