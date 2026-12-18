import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../container.js';
import { z } from 'zod';

export interface AnalyticsDomain {
  readonly container: Container;
}

// Zod schemas for analytics domain - schema definitions only
export const overviewQuerySchema = z.object({
  station: z.string().optional(),
  stationId: z.string().optional(),
  period: z.enum(['today', '7d', '30d']).optional().default('7d'),
});

export type OverviewQuery = z.infer<typeof overviewQuerySchema>;

// Route handler type - the actual handler receives data from the caller
export type AnalyticsOverviewHandler = (
  request: FastifyRequest,
  reply: FastifyReply,
  // These are provided by the caller (app.ts or route file)
  tenantId: string,
  stationFilter: string | null,
  from: Date
) => Promise<any>;

// Schema for the full overview request
export const analyticsOverviewSchema = z.object({
  station: z.string().optional(),
  stationId: z.string().optional(),
  period: z.enum(['today', '7d', '30d']).optional().default('7d'),
});
