import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { stationParamsSchema } from './stations-domain.ts';

export function registerStationsDomain(
  app: FastifyInstance,
  container: Container,
  dependencies: any
): void {
  // Stations schemas and types available for use
}
