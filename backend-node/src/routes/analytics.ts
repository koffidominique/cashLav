import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Container } from '../container.js';
import type { ActiveMembership } from '../modules/auth/membership-repository.js';
import { authorize, type ActorMembership } from '../modules/authorization/rbac.js';
import { AnalyticsScopeError } from '../modules/analytics/analytics-service.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';

interface AnalyticsQuery {
  station?: string;
  stationId?: string;
  period?: string;
}

interface ScopedRequest {
  id: string;
  tenantId: string;
  stationId?: string;
  membership: ActiveMembership;
}

export function registerAnalyticsRoutes(app: FastifyInstance, container: Container): void {
  app.get(
    '/api/v1/app/analytics/overview',
    {
      preHandler: [app.authenticate, requireScope, requirePermission(container.memberships, 'analytics.view')],
      schema: { summary: 'Get analytics overview', security: [{ bearerAuth: [] }] },
    },
    async (request, reply) => {
      const scoped = request as unknown as ScopedRequest;
      const query = request.query as AnalyticsQuery;
      const requestedStation = query.station ?? query.stationId ?? scoped.stationId;
      if (!requestedStation) {
        return reply.code(403).send({ error: 'Station scope required', code: 'STATION_MISMATCH', requestId: request.id });
      }
      if (requestedStation === 'ALL' && !['OWNER', 'SUPERADMIN'].includes(scoped.membership.role)) {
        return reply.code(403).send({ error: 'Cross-station analytics unavailable', code: 'CROSS_STATION_DENIED', requestId: request.id });
      }
      const actor: ActorMembership = {
        userId: request.identity?.subject ?? '', tenantId: scoped.membership.tenantId,
        stationIds: scoped.membership.stationIds, role: scoped.membership.role,
        active: true, permissions: scoped.membership.permissions,
      };
      if (requestedStation !== 'ALL' && !authorize(actor, 'analytics.view', {
        tenantId: scoped.tenantId, stationId: requestedStation,
      }).allowed) {
        return reply.code(403).send({ error: 'Station scope denied', code: 'STATION_MISMATCH', requestId: request.id });
      }

      if (!container.databaseAvailable || !container.analyticsService) {
        return reply.code(503).send({
          error: 'Database unavailable',
          code: 'DATABASE_UNAVAILABLE',
          requestId: request.id,
        });
      }

      try {
        const payload = await container.analyticsService.overview(
          {
            tenantId: scoped.tenantId,
            stationId: requestedStation === 'ALL' ? undefined : requestedStation,
            stationParam: requestedStation === 'ALL' ? 'ALL' : undefined,
            period: query.period,
          },
          actor,
        );
        return reply.code(200).send(payload);
      } catch (error) {
        if (error instanceof AnalyticsScopeError) {
          return reply.code(403).send({
            error: error.message,
            code: 'CROSS_STATION_DENIED',
            requestId: request.id,
          });
        }
        app.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Analytics overview failed');
        return reply.code(503).send({
          error: 'Analytics service unavailable',
          code: 'ANALYTICS_UNAVAILABLE',
          requestId: request.id,
        });
      }
    },
  );
}