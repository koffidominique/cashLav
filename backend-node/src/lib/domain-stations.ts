import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../container.js';
import { z } from 'zod';

export interface StationsDomain {
  readonly container: Container;
}

// Zod schemas for stations domain - schema definitions only
export const stationParamsSchema = z.object({
  stationId: z.string().min(1),
});

export type StationParams = z.infer<typeof stationParamsSchema>;

// Schema for station snapshot request
export const stationSnapshotSchema = z.object({
  stationId: z.string().min(1),
});
