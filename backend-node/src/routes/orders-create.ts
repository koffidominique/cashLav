import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { withOrderWorkspace } from './order-workspace.js';
import type { Container } from '../container.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';
import { requireCashStation, type ScopedRequest } from './cash-support.js';

const orderSchema = z.object({
  licensePlate: z.string().trim().max(32),
  vehicleModel: z.string().trim().max(255),
  category: z.string().trim().min(1).max(50),
  clientName: z.string().trim().max(120),
  clientPhone: z.string().trim().max(32),
  packageId: z.string().trim().min(1).max(100),
  extraOptionIds: z.array(z.string().min(1).max(100)).max(30),
  bayId: z.string().min(1).max(100).optional(),
  washerId: z.string().min(1).max(100).optional(),
}).strict();

export function registerOrderCreateRoute(app: FastifyInstance, container: Container): void {
  app.post('/api/v1/app/orders', {
    preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'tickets.create')],
  }, async (request, reply) => {
    const scoped = request as ScopedRequest;
    const parsed = orderSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: 'Commande invalide', code: 'VALIDATION_ERROR', requestId: request.id });
    const body = parsed.data;
    if (body.washerId && !body.bayId) return reply.code(400).send({ error: 'Une baie est requise pour affecter un laveur', code: 'BAY_REQUIRED', requestId: request.id });
    const key = request.headers['idempotency-key'];
    if (typeof key !== 'string' || !key.trim() || key.length > 128) {
      return reply.code(400).send({ error: 'Clé d’idempotence requise', code: 'IDEMPOTENCY_KEY_REQUIRED', requestId: request.id });
    }
    if (!container.ticketsWritesEnabled) return reply.code(503).send({ error: 'Création de tickets désactivée', code: 'TICKETS_UNAVAILABLE', requestId: request.id });
    if (!container.ticketsWriteService) return reply.code(503).send({ error: 'Base indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
    try {
      const result = await container.ticketsWriteService.createTicket({
        tenantId: scoped.tenantId, stationId: scoped.stationId, vehicleCategory: body.category,
        servicePackageId: body.packageId, enforceLoyalty: true, extraOptionIds: body.extraOptionIds,
        vehiclePlate: body.licensePlate, vehicleModel: body.vehicleModel,
        clientName: body.clientName, clientPhone: body.clientPhone, ...(body.bayId ? { washBayId: body.bayId } : {}), ...(body.washerId ? { washerId: body.washerId } : {}),
      }, key);
      if (!result.ok) return reply.code(result.failure.kind === 'conflict' ? 409 : 404).send({
        error: result.failure.message, code: result.failure.kind === 'conflict' ? result.failure.code ?? 'IDEMPOTENCY_CONFLICT' : 'PACKAGE_NOT_FOUND', requestId: request.id,
      });
      return reply.code(201).send(await withOrderWorkspace(container, scoped, { ticketId: result.ticket.id }));
    } catch (error) {
      request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Order creation failed');
      return reply.code(503).send({ error: 'Service de tickets indisponible', code: 'DATABASE_UNAVAILABLE', requestId: request.id });
    }
  });
}
