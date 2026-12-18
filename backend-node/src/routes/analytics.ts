import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { Container } from '../container.js';
import type { ActiveMembership } from '../modules/auth/membership-repository.js';
import type { ActorMembership } from '../modules/authorization/rbac.js';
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
      const effectiveStation = query.station ?? query.stationId;

      if (effectiveStation === 'ALL' && scoped.membership.role === 'CASHIER') {
        return reply.code(403).send({
          error: 'Cross-station scope denied',
          code: 'CROSS_STATION_DENIED',
          requestId: request.id,
        });
      }

      if (!container.databaseAvailable || !container.analyticsService) {
        return reply.code(503).send({
          error: 'Database unavailable',
          code: 'DATABASE_UNAVAILABLE',
          requestId: request.id,
        });
      }

      try {
        const actor: ActorMembership = {
          userId: request.identity?.subject ?? '',
          tenantId: scoped.membership.tenantId,
          stationIds: scoped.membership.stationIds,
          role: scoped.membership.role,
          active: true,
          permissions: scoped.membership.permissions,
        };
        const payload = await container.analyticsService.overview(
          {
            tenantId: scoped.tenantId,
            stationId: query.stationId,
            stationParam: query.station,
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