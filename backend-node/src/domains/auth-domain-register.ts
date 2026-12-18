import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { loginSchema } from './auth-domain.ts';

export function registerAuthDomain(
  app: FastifyInstance,
  container: Container,
  dependencies: { tokenVerifier: any }
): void {
  // Auth schemas and types available for use
}
