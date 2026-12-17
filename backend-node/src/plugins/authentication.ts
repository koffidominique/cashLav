import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AuthenticationError, readBearerToken, type AuthenticatedIdentity, type TokenVerifier } from '../modules/auth/token-verifier.js';
import { authorize, type Permission, type ActorMembership } from '../modules/authorization/rbac.js';
import type { MembershipResolver } from '../modules/auth/membership-repository.js';
import { runWithContext, createRequestContext } from '../lib/request-context.js';

declare module 'fastify' {
  interface FastifyRequest {
    identity: AuthenticatedIdentity | null;
  }
}

export function registerAuthentication(app: FastifyInstance, verifier: TokenVerifier): void {
  app.decorateRequest('identity', null);
  app.addHook('onRequest', async (request) => {
    const context = createRequestContext({
      tenantId: (request.headers['x-tenant-id'] as string) ?? null,
      stationId: (request.headers['x-station-id'] as string) ?? null,
      userId: null,
      userRole: null,
      requestId: request.id,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent'] ?? null,
    });
    request.requestContext = context;
  });
  app.decorate('authenticate', async (request: FastifyRequest) => {
    const token = readBearerToken(request.headers.authorization);
    if (!token) throw new AuthenticationError('Bearer token required');
    request.identity = await verifier.verify(token);
  });
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest) => Promise<void>;
  }
}

declare module 'fastify' {
  interface FastifyRequest {
    requestContext: ReturnType<typeof createRequestContext>;
  }
}

export function requirePermission(memberships: MembershipResolver, permission: Permission) {
  return async (request: FastifyRequest, reply: { code(status: number): { send(payload: unknown): unknown } }): Promise<unknown> => {
    if (!request.identity) return reply.code(401).send({ error: 'Authentication required' });
    const tenantId = request.headers['x-tenant-id'];
    const stationId = request.headers['x-station-id'];
    if (typeof tenantId !== 'string' || !tenantId || (stationId !== undefined && typeof stationId !== 'string')) {
      return reply.code(400).send({ error: 'A valid tenant scope is required' });
    }
    try {
      const current = await memberships.listActiveMemberships(request.identity.subject);
      const membership = current.find((candidate) => candidate.tenantId === tenantId);
      if (!membership) return reply.code(403).send({ error: 'Access denied', code: 'TENANT_SCOPE_DENIED' });
      const actor: ActorMembership = {
        userId: request.identity.subject,
        tenantId: membership.tenantId,
        stationIds: membership.stationIds,
        role: membership.role,
        active: true,
        permissions: membership.permissions,
      };
      const decision = authorize(actor, permission, { tenantId, ...(typeof stationId === 'string' ? { stationId } : {}) });
      if (!decision.allowed) return reply.code(403).send({ error: 'Access denied', code: decision.reason });
      if (request.requestContext) {
        request.requestContext.userId = actor.userId;
        request.requestContext.userRole = actor.role;
        request.requestContext.tenantId = tenantId;
        if (typeof stationId === 'string') {
          request.requestContext.stationId = stationId;
        }
      }
      return undefined;
    } catch (error) {
      request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Authorization membership lookup failed');
      return reply.code(503).send({ error: 'Authorization service unavailable' });
    }
  };
}
