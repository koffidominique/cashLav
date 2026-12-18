import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { healthCheckSchema } from './health-domain.ts';

export function registerHealthDomain(
  app: FastifyInstance,
  container: Container,
  dependencies: any
): void {
  // Health routes registered directly in app.ts
}
