import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { Container } from '../container.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';
import { TransitionError } from '../modules/tickets/ticket-transition.js';
import { requireCashStation, type ScopedRequest } from './cash-support.js';
import { withOrderWorkspace } from './order-workspace.js';

const schema = z.object({ status: z.enum(['EN_LAVAGE', 'FINITION', 'PRET_A_ENCAISSER', 'ANNULE']),
  bayId: z.string().min(1).max(100).optional(), washerId: z.string().min(1).max(100).optional(),
  cancelReason: z.string().trim().min(1).max(255).optional() }).strict();

export function registerOrderTransitionRoute(app: FastifyInstance, container: Container): void {
  app.patch('/api/v1/app/orders/:ticketId/status', {
    preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'tickets.update')],
  }, async (request, reply) => {
    const scoped = request as ScopedRequest;
    const body = schema.safeParse(request.body);
    const params = z.object({ ticketId: z.string().uuid() }).safeParse(request.params);
    if (!body.success || !params.success) return reply.code(400).send({ error: 'Transition invalide ou non prise en charge', code: 'VALIDATION_ERROR', requestId: request.id });
    if (!container.ticketsWritesEnabled) return reply.code(503).send({ error: 'Modification de tickets désactivée', code: 'TICKETS_UNAVAILABLE', requestId: request.id });
    if (!container.ticketTransitionService) return reply.code(503).send({ error: 'Base indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
    try {
      const result = await container.ticketTransitionService.transition({ tenantId: scoped.tenantId, stationId: scoped.stationId,
        ticketId: params.data.ticketId, ...body.data,
        ...(body.data.cancelReason ? { cancelReason: body.data.cancelReason } : {}) });
      return reply.send(await withOrderWorkspace(container, scoped, result));
    } catch (error) {
      if (error instanceof TransitionError) return reply.code(error.statusCode).send({ error: error.message, code: error.code, requestId: request.id });
      request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Ticket transition failed');
      return reply.code(503).send({ error: 'Service de tickets indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
    }
  });
  app.patch('/api/v1/app/bays/:bayId', {
    preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'tickets.update')],
  }, async (request, reply) => {
    const scoped = request as ScopedRequest;
    const body = z.object({ status: z.enum(['LIBRE', 'MAINTENANCE']) }).strict().safeParse(request.body);
    const params = z.object({ bayId: z.string().uuid() }).safeParse(request.params);
    if (!body.success || !params.success) return reply.code(400).send({ error: 'Statut de baie invalide', code: 'VALIDATION_ERROR', requestId: request.id });
    if (!container.ticketsWritesEnabled) return reply.code(503).send({ error: 'Modification de tickets désactivée', code: 'TICKETS_UNAVAILABLE', requestId: request.id });
    if (!container.ticketTransitionService) return reply.code(503).send({ error: 'Base indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
    try {
      const result = await container.ticketTransitionService.updateBay(scoped.tenantId, scoped.stationId, params.data.bayId, body.data.status);
      return reply.send(await withOrderWorkspace(container, scoped, result));
    } catch (error) {
      if (error instanceof TransitionError) return reply.code(error.statusCode).send({ error: error.message, code: error.code, requestId: request.id });
      request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Bay update failed');
      return reply.code(503).send({ error: 'Service de baies indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
    }
  });

}
