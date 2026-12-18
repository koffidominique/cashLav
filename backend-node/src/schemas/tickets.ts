import type { FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';

export const createTicketSchema = z.object({
  tenantId: z.string().min(1).optional(),
  stationId: z.string().min(1).optional(),
  vehiclePlate: z.string().trim().min(1).max(32).optional(),
  vehicleCategory: z.string().min(1),
  servicePackageId: z.string().min(1),
  clientName: z.string().trim().max(120).optional(),
  clientPhone: z.string().trim().max(32).optional(),
  washBayId: z.string().min(1).optional(),
});

export type CreateTicketInput = z.infer<typeof createTicketSchema>;

export function validateBody(schema: z.ZodTypeAny) {
  return async (request: FastifyRequest, reply: FastifyReply) => {
    const parsed = schema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid request body',
        code: 'VALIDATION_ERROR',
        details: parsed.error.issues,
        requestId: request.id,
      });
    }
    request.body = parsed.data;
  };
}