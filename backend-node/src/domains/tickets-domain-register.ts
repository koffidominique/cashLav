import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { createTicketBodySchema } from './tickets-domain.ts';

export function registerTicketsDomain(
  app: FastifyInstance,
  container: Container,
  dependencies: { ticketsWritesEnabled: boolean }
): void {
  // Ticket schemas and types available for use
}
