import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { AppConfig } from './config/env.js';
import { registerAuthentication } from './plugins/authentication.js';
import type { TokenVerifier } from './modules/auth/token-verifier.js';
import type { MembershipResolver } from './modules/auth/membership-repository.js';

export interface AppDependencies {
  config: Pick<AppConfig, 'NODE_ENV' | 'LOG_LEVEL' | 'FRONTEND_URL'>;
  database: { health: { ping(): Promise<void> } };
  tokenVerifier: TokenVerifier;
  memberships: MembershipResolver;
  logger?: boolean;
}

export async function buildApp(dependencies: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: dependencies.logger === false ? false : {
      level: dependencies.config.LOG_LEVEL,
      redact: { paths: ['req.headers.authorization', 'req.headers.cookie', '*.password', '*.accessToken', '*.refreshToken', '*.DATABASE_URL'], censor: '[REDACTED]' },
    },
    trustProxy: false,
    bodyLimit: 1_048_576,
    requestIdHeader: 'x-request-id',
    genReqId: () => crypto.randomUUID(),
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: dependencies.config.FRONTEND_URL, credentials: true });
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });
  registerAuthentication(app, dependencies.tokenVerifier);

  await app.register(swagger, {
    openapi: {
      info: { title: 'ServLavAuto API', version: '2.0.0', description: 'API métier ServLavAuto' },
      servers: [{ url: '/' }],
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    },
  });
  await app.register(swaggerUi, { routePrefix: '/documentation' });

  app.get('/api/v1/auth/session', {
    preHandler: app.authenticate,
    schema: {
      summary: 'Resolve verified Neon Auth identity to current active ERP memberships',
      security: [{ bearerAuth: [] }],
      response: {
        200: { type: 'object', properties: {
          authenticated: { type: 'boolean' },
          user: { type: 'object', properties: { id: { type: 'string' }, email: { type: 'string' } }, required: ['id'] },
          memberships: { type: 'array', items: { type: 'object', properties: {
            tenantId: { type: 'string' }, stationIds: { type: 'array', items: { type: 'string' } }, role: { type: 'string' }, permissions: { type: 'array', items: { type: 'string' } },
          }, required: ['tenantId', 'stationIds', 'role', 'permissions'] } },
        }, required: ['authenticated', 'user', 'memberships'] },
        401: { type: 'object', properties: { error: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'requestId'] },
        403: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' } }, required: ['error', 'code'] },
        503: { type: 'object', properties: { error: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'requestId'] },
      },
    },
  }, async (request, reply) => {
    const identity = request.identity;
    if (!identity) return reply.code(401).send({ error: 'Authentication required', requestId: request.id });
    try {
      const memberships = await dependencies.memberships.listActiveMemberships(identity.subject);
      if (memberships.length === 0) return reply.code(403).send({ error: 'No active ERP membership', code: 'NO_ACTIVE_MEMBERSHIP' });
      const user: { id: string; email?: string } = { id: identity.subject };
      if (identity.email) user.email = identity.email;
      return { authenticated: true, user, memberships };
    } catch (error) {
      request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Membership resolution failed');
      return reply.code(503).send({ error: 'Membership service unavailable', requestId: request.id });
    }
  });

  app.get('/api/v1/auth/identity', {
    preHandler: app.authenticate,
    schema: {
      summary: 'Return the verified identity from the Neon Auth bearer token',
      security: [{ bearerAuth: [] }],
      response: { 200: { type: 'object', properties: { subject: { type: 'string' }, email: { type: 'string' }, expiresAt: { type: 'number' } }, required: ['subject', 'expiresAt'] } },
    },
  }, async (request) => request.identity);

  app.get('/health', {
    schema: { summary: 'Liveness probe', response: { 200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] } } },
  }, async () => ({ status: 'ok' }));

  app.get('/ready', {
      schema: { summary: 'Database readiness probe', response: { 200: { type: 'object', properties: { ready: { type: 'boolean' } }, required: ['ready'] }, 503: { type: 'object', properties: { ready: { type: 'boolean' } }, required: ['ready'] } } },
  }, async (_request, reply) => {
    try {
      await dependencies.database.health.ping();
      return { ready: true };
    } catch (error) {
      app.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Database readiness check failed');
      return reply.code(503).send({ ready: false });
    }
  });

  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ errorName: error.name, statusCode: error.statusCode, code: error.code }, 'Unhandled request error');
    const statusCode = error.statusCode && error.statusCode >= 400 && error.statusCode < 600 ? error.statusCode : 500;
    return reply.code(statusCode).send({ error: statusCode === 500 ? 'Internal Server Error' : error.message, requestId: request.id });
  });

  return app;
}
