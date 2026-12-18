import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../container.js';
import { z } from 'zod';

export interface HealthDomain {
  readonly container: Container;
}

// Zod schemas for health domain - schema definitions only
export const healthCheckSchema = z.object({
  detailed: z.boolean().optional().default(false),
});

export type HealthCheckSchema = z.infer<typeof healthCheckSchema>;

// Schema for health check request
export const healthCheckRequestSchema = z.object({
  detailed: z.boolean().optional().default(false),
});
