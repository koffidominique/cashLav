import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AuthService } from '../modules/auth/auth-service.js';
import { readBearerToken } from '../modules/auth/token-verifier.js';

export function registerAuthSessionRoutes(app: FastifyInstance, authService: AuthService): void {
  app.get(
    '/api/v1/auth/session',
    {
      preHandler: app.authenticate,
      schema: {
        summary: 'Resolve verified Neon Auth identity to current active ERP memberships',
        security: [{ bearerAuth: [] }],
        response: {
          200: {
            type: 'object',
            properties: {
              session: {
                type: 'object',
                properties: {
                  accessToken: { type: 'string' },
                  refreshToken: { type: 'string' },
                  expiresAt: { type: 'number' },
                  email: { type: 'string' },
                  tenantId: { type: 'string' },
                  stationId: { type: 'string' },
                  actorRole: { type: 'string' },
                },
                required: ['accessToken', 'refreshToken', 'expiresAt', 'email', 'tenantId', 'stationId', 'actorRole'],
              },
            },
            required: ['session'],
          },
          401: { type: 'object', properties: { error: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'requestId'] },
          403: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' } }, required: ['error', 'code'] },
          503: { type: 'object', properties: { error: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'requestId'] },
        },
      },
    },
    async (request, reply) => {
      const identity = request.identity;
      if (!identity) return reply.code(401).send({ error: 'Authentication required', requestId: request.id });
      const token = readBearerToken(request.headers.authorization);
      if (!token) return reply.code(401).send({ error: 'Bearer token required', requestId: request.id });
      try {
        const result = await authService.getSession(token);
        return reply.code(200).send(result);
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message === 'No active ERP membership') {
          return reply.code(403).send({ error: 'No active ERP membership', code: 'NO_ACTIVE_MEMBERSHIP', requestId: request.id });
        }
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Session resolution failed');
        return reply.code(503).send({ error: 'Membership service unavailable', requestId: request.id });
      }
    },
  );

  app.get(
    '/api/v1/auth/identity',
    {
      preHandler: app.authenticate,
      schema: {
        summary: 'Return the verified identity from the Neon Auth bearer token',
        security: [{ bearerAuth: [] }],
        response: { 200: { type: 'object', properties: { subject: { type: 'string' }, email: { type: 'string' }, expiresAt: { type: 'number' } }, required: ['subject', 'expiresAt'] } },
      },
    },
    async (request) => request.identity,
  );

  app.get(
    '/api/v1/auth/config',
    {
      schema: {
        summary: 'Return Neon Auth provider configuration status',
        response: {
          200: {
            type: 'object',
            properties: { configured: { type: 'boolean' }, emailActionsReady: { type: 'boolean' }, signupReady: { type: 'boolean' } },
            required: ['configured', 'emailActionsReady', 'signupReady'],
          },
        },
      },
    },
    async (_request, reply) => reply.code(200).send(await authService.getConfig()),
  );
}