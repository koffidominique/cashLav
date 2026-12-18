import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import type { ActiveMembership } from '../modules/auth/membership-repository.js';
import { WorkspaceConfigurationError, WorkspaceScopeError } from '../modules/workspace/workspace-service.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';

export function registerWorkspaceRoutes(app: FastifyInstance, container: Container) {
  app.get('/api/v1/app/workspace', {
    preHandler: [app.authenticate, requireScope, requirePermission(container.memberships, 'workspace.view')],
  }, async (request, reply) => {
    const scoped = request as unknown as { tenantId: string; stationId?: string; membership: ActiveMembership };
    const query = request.query as { stationId?: string };
    if (!scoped.stationId || (query.stationId && query.stationId !== scoped.stationId) ||
        !scoped.membership.stationIds.includes(scoped.stationId)) {
      return reply.code(403).send({ error: 'Station scope denied', code: 'STATION_MISMATCH' });
    }
    if (!container.workspaceService) return reply.code(503).send({ error: 'Database unavailable', code: 'DATABASE_UNAVAILABLE' });
    try {
      const workspace = await container.workspaceService.getWorkspace(scoped.tenantId, scoped.stationId, scoped.membership.stationIds, scoped.membership.permissions);
      return reply.send({ workspace });
    } catch (error) {
      if (error instanceof WorkspaceScopeError) return reply.code(403).send({ error: error.message, code: 'WORKSPACE_SCOPE_DENIED' });
      if (error instanceof WorkspaceConfigurationError) return reply.code(503).send({ error: error.message, code: 'WORKSPACE_NOT_CONFIGURED' });
      request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Workspace query failed');
      return reply.code(503).send({ error: 'Workspace unavailable', code: 'WORKSPACE_UNAVAILABLE' });
    }
  });
}
