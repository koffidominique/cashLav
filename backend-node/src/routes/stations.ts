import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Container } from '../container.js';
import type { ActiveMembership } from '../modules/auth/membership-repository.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';

interface ScopedRequest {
  id: string;
  tenantId: string;
  stationId?: string;
  membership: ActiveMembership;
}

export function registerStationsRoutes(app: FastifyInstance, container: Container): void {
  app.get(
    '/api/v1/stations/:stationId/snapshot',
    {
      preHandler: [app.authenticate, requireScope, requirePermission(container.memberships, 'dashboard.view')],
      schema: { summary: 'Get station snapshot', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      const scoped = request as unknown as ScopedRequest;
      const stationId = (request.params as { stationId: string }).stationId;

      if (!scoped.stationId || stationId !== scoped.stationId) {
        return reply.code(403).send({ error: 'Station scope mismatch', code: 'STATION_MISMATCH', requestId: request.id });
      }

      if (!container.databaseAvailable || !container.stationsRepository) {
        return reply.code(503).send({
          error: 'Database unavailable',
          code: 'DATABASE_UNAVAILABLE',
          requestId: request.id,
        });
      }

      const station = await container.stationsRepository.findActiveStation(scoped.tenantId, stationId);
      if (!station) {
        return reply.code(404).send({
          error: 'Station not found',
          code: 'STATION_NOT_FOUND',
          requestId: request.id,
        });
      }

      return reply.code(200).send({
        stationId: station.id,
        status: 'online',
        station,
      });
    },
  );
}