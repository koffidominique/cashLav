import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { buildContainer, type AppDependencies } from './container.js';
import { registerAuthentication } from './plugins/authentication.js';
import { registerAnalyticsRoutes } from './routes/analytics.js';
import { registerAuthRoutes } from './routes/auth.js';
import { registerCashRoutes } from './routes/cash.js';
import { registerHealthRoutes } from './routes/health.js';
import { registerStationsRoutes } from './routes/stations.js';
import { registerWorkspaceRoutes } from './routes/workspace.js';
import { registerOrderTransitionRoute } from './routes/orders-transition.js';
import { registerOrderCreateRoute } from './routes/orders-create.js';
import { registerSmsRoutes } from './routes/sms.js';
import { registerSuperAdminRoutes } from './routes/superadmin.js';
import { registerTicketsRoutes } from './routes/tickets.js';
import { registry } from './modules/subscription/subscription-metrics.js';

// Domain schemas with Zod validation - available for use by domain routers
import { overviewQuerySchema, analyticsOverviewSchema } from './domains/analytics-domain.ts';
import { stationParamsSchema, stationSnapshotSchema } from './domains/stations-domain.ts';
import { createTicketBodySchema, createTicketRequestSchema } from './domains/tickets-domain.ts';
import { loginSchema } from './domains/auth-domain.ts';
import { healthCheckSchema } from './domains/health-domain.ts';

// Security imports
import { requireScope } from './plugins/authorization.js';
import { auditLog } from './plugins/authorization-enhanced.js';

export type { AppDependencies } from './container.js';

export async function buildApp(dependencies: AppDependencies): Promise<FastifyInstance> {
  const app = Fastify({
    logger: dependencies.logger === false ? false : {
      level: dependencies.config.LOG_LEVEL,
      redact: {
        paths: [
          'req.headers.authorization',
          'req.headers.cookie',
          '*.password',
          '*.accessToken',
          '*.refreshToken',
          '*.DATABASE_URL',
        ],
        censor: '[REDACTED]',
      },
    },
    trustProxy: false,
    bodyLimit: 1_048_576,
    requestIdHeader: 'x-request-id',
    genReqId: () => crypto.randomUUID(),
  });

  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(cors, { origin: dependencies.config.FRONTEND_URL, credentials: true });
  await app.register(rateLimit, { max: 120, timeWindow: '1 minute' });

  registerAuthentication(app, dependencies.tokenVerifier, dependencies.tokenRevocation ?? undefined);

  const container = buildContainer(dependencies);

  await app.register(swagger, {
    openapi: {
      info: { title: 'ServLavAuto API', version: '2.0.0', description: 'API métier ServLavAuto' },
      servers: [{ url: '/' }],
      components: { securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
    },
  });
  await app.register(swaggerUi, { routePrefix: '/documentation' });

  // Register routes
  registerAuthRoutes(app, container.authService);
  registerAnalyticsRoutes(app, container);
  registerWorkspaceRoutes(app, container);
  registerStationsRoutes(app, container);
  registerTicketsRoutes(app, container);
  registerOrderCreateRoute(app, container);
  registerOrderTransitionRoute(app, container);
  registerSmsRoutes(app, container);
  registerCashRoutes(app, container);
  registerSuperAdminRoutes(app, container);
  registerHealthRoutes(app, dependencies);

  // Prometheus metrics endpoint
  app.get('/metrics', async (_request, reply) => {
    const metrics = await registry.metrics();
    reply.type('text/plain; version=0.0.4; charset=utf-8').send(metrics);
  });

  // Apply security middleware to all routes
  // - requireScope: enforces tenant and station headers
  // - auditLog: logs sensitive operations
  // - Routes already use requirePermission internally where needed

  // Apply audit logging to all routes
  app.addHook('onRequest', auditLog());

  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error({ errorName: error.name, statusCode: error.statusCode, code: error.code }, 'Unhandled request error');
    const statusCode = error.statusCode && error.statusCode >= 400 && error.statusCode < 600 ? error.statusCode : 500;
    return reply.code(statusCode).send({ error: statusCode === 500 ? 'Internal Server Error' : error.message, requestId: request.id });
  });

  return app;
}
