import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { ActiveMembership } from '../modules/auth/membership-repository.js';
import { AuthenticationError, readBearerToken, type AuthenticatedIdentity, type TokenVerifier } from '../modules/auth/token-verifier.js';
import type { TokenRevocation } from '../modules/auth/token-revocation.js';
import { createRequestContext } from '../lib/request-context.js';

export { requirePermission, requireScope } from './authorization.js';

declare module 'fastify' {
  interface FastifyRequest {
    identity: AuthenticatedIdentity | null;
    membership?: ActiveMembership;
  }
}

export function registerAuthentication(app: FastifyInstance, verifier: TokenVerifier, revocation?: TokenRevocation): void {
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
    const identity = await verifier.verify(token);
    if (revocation && await revocation.isRevoked(token, identity.expiresAt)) {
      throw new AuthenticationError('Token has been revoked');
    }
    request.identity = identity;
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
