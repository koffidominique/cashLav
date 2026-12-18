import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Container } from '../container.js';
import type { ActiveMembership } from '../modules/auth/membership-repository.js';
import type { CreateTicketCommand } from '../modules/tickets/tickets-service-tx.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';
import { createTicketSchema } from '../schemas/tickets.js';

interface ScopedRequest {
  id: string;
  tenantId: string;
  stationId?: string;
  membership: ActiveMembership;
}

interface CreateTicketBody {
  tenantId?: string;
  stationId?: string;
  vehicleCategory: string;
  servicePackageId: string;
  vehiclePlate?: string;
  clientName?: string;
}

export function registerTicketsRoutes(app: FastifyInstance, container: Container): void {
  app.post(
    '/api/v1/tickets',
    {
      preHandler: [
        app.authenticate,
        requireScope,
        requirePermission(container.memberships, 'tickets.create'),
      ],
      schema: { summary: 'Create a new wash ticket', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      const scoped = request as unknown as ScopedRequest;
      const rawBody = (request.body && typeof request.body === 'object' ? request.body : {}) as CreateTicketBody;
      const stationId = typeof rawBody.stationId === 'string' ? rawBody.stationId : scoped.stationId;

      if (typeof rawBody.tenantId === 'string' && rawBody.tenantId !== scoped.tenantId) {
        return reply.code(403).send({
          error: 'Tenant scope mismatch',
          code: 'TENANT_SCOPE_DENIED',
          requestId: request.id,
        });
      }

      if (
        stationId &&
        stationId !== scoped.stationId
      ) {
        return reply.code(403).send({
          error: 'Station scope mismatch',
          code: 'STATION_MISMATCH',
          requestId: request.id,
        });
      }

      if (!container.ticketsWritesEnabled) {
        request.log.warn('Ticket creation is not enabled in this deployment');
        return reply.code(503).send({
          error: 'Tickets service unavailable',
          code: 'TICKETS_UNAVAILABLE',
          requestId: request.id,
        });
      }

      const parsed = createTicketSchema.safeParse(rawBody);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'Invalid request body',
          code: 'VALIDATION_ERROR',
          details: parsed.error.issues,
          requestId: request.id,
        });
      }
      const body = parsed.data;

      if (!stationId) {
        return reply.code(400).send({
          error: 'Station scope required',
          code: 'STATION_SCOPE_REQUIRED',
          requestId: request.id,
        });
      }

      if (!container.databaseAvailable || !container.ticketsWriteService) {
        return reply.code(503).send({
          error: 'Database unavailable',
          code: 'DATABASE_UNAVAILABLE',
          requestId: request.id,
        });
      }

      const command: CreateTicketCommand = {
        tenantId: scoped.tenantId,
        stationId,
        vehicleCategory: body.vehicleCategory,
        servicePackageId: body.servicePackageId,
      };
      if (body.vehiclePlate !== undefined) command.vehiclePlate = body.vehiclePlate;
      if (body.clientName !== undefined) command.clientName = body.clientName;
      if (body.clientPhone !== undefined) command.clientPhone = body.clientPhone;
      if (body.washBayId !== undefined) command.washBayId = body.washBayId;

      const idempotencyKey = request.headers['idempotency-key'];
      const key = typeof idempotencyKey === 'string' && idempotencyKey.length > 0 ? idempotencyKey : undefined;

      try {
        const result = await container.ticketsWriteService.createTicket(command, key);
        if (result.ok) return reply.code(201).send(result.ticket);
        if (result.failure.kind === 'conflict') {
          return reply.code(409).send({
            error: result.failure.message,
            code: result.failure.code ?? 'IDEMPOTENCY_CONFLICT',
            requestId: request.id,
          });
        }
        return reply.code(404).send({
          error: result.failure.message,
          code: 'TICKET_NOT_FOUND',
          requestId: request.id,
        });
      } catch (error) {
        request.log.error(
          { errorName: error instanceof Error ? error.name : 'UnknownError' },
          'Ticket creation failed',
        );
        return reply.code(503).send({
          error: 'Tickets service unavailable',
          code: 'DATABASE_UNAVAILABLE',
          requestId: request.id,
        });
      }
    },
  );
}