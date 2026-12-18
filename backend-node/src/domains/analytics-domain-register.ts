import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { overviewQuerySchema } from './analytics-domain.ts';

export function registerAnalyticsDomain(
  app: FastifyInstance,
  container: Container,
  dependencies: any
): void {
  // Analytics schemas and types available for use
}
