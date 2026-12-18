import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../container.js';
import { z } from 'zod';

export interface TicketsDomain {
  readonly container: Container;
  readonly ticketsWritesEnabled: boolean;
}

// Zod schemas for tickets domain - schema definitions only
export const createTicketBodySchema = z.object({
  vehicleCategory: z.string().min(1),
  servicePackageId: z.string().min(1),
});

export type CreateTicketBody = z.infer<typeof createTicketBodySchema>;

// Schema for create ticket request
export const createTicketRequestSchema = z.object({
  vehicleCategory: z.string().min(1),
  servicePackageId: z.string().min(1),
  vehiclePlate: z.string().trim().max(32).optional(),
  clientName: z.string().trim().max(120).optional(),
});
