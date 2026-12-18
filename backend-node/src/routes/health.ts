import type { FastifyInstance } from 'fastify';
import type { AppDependencies } from '../container.js';

export function registerHealthRoutes(app: FastifyInstance, dependencies: AppDependencies): void {
  app.get(
    '/health',
    {
      schema: {
        summary: 'Liveness probe',
        response: { 200: { type: 'object', properties: { status: { type: 'string' } }, required: ['status'] } },
      },
    },
    async () => ({ status: 'ok' }),
  );

  app.get(
    '/ready',
    {
      schema: {
        summary: 'Database readiness probe',
        response: {
          200: { type: 'object', properties: { ready: { type: 'boolean' } }, required: ['ready'] },
          503: { type: 'object', properties: { ready: { type: 'boolean' } }, required: ['ready'] },
        },
      },
    },
    async (_request, reply) => {
      try {
        await dependencies.database.health.ping();
        return reply.code(200).send({ ready: true });
      } catch (error) {
        app.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Database readiness check failed');
        return reply.code(503).send({ ready: false });
      }
    },
  );
}