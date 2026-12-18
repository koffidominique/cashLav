import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import type { Container } from '../container.js';
import { z } from 'zod';

export interface AuthDomain {
  readonly container: Container;
  readonly authService: import('../modules/auth/auth-service.js').AuthService;
}

// Zod schemas for auth domain - only schema definitions, no container dependencies
export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(5),
});

export const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(5),
  fullName: z.string().min(2),
});

export const refreshSchema = z.object({
  refreshToken: z.string().min(1),
});

export const recoverSchema = z.object({
  email: z.string().email(),
});

export type LoginInput = z.infer<typeof loginSchema>;
export type SignupInput = z.infer<typeof signupSchema>;
export type RefreshInput = z.infer<typeof refreshSchema>;
export type RecoverInput = z.infer<typeof recoverSchema>;

// Route handlers with Zod validation - receive data via parameters
export async function loginHandler(
  fastify: FastifyInstance,
  _domain: AuthDomain,
  request: FastifyRequest,
  reply: FastifyReply
) {
  const body = loginSchema.parse(request.body as any);
  // Access authService through container in the caller
  // This handler just validates and passes through
  const authService = (fastify as any).container?.authService;
  if (!authService) return reply.code(503).send({ error: 'Auth service unavailable' });
  const result = await authService.login({ email: body.email, password: body.password });
  return reply.code(200).send(result);
}

export async function signupHandler(
  fastify: FastifyInstance,
  _domain: AuthDomain,
  request: FastifyRequest,
  reply: FastifyReply
) {
  const body = signupSchema.parse(request.body as any);
  const authService = (fastify as any).container?.authService;
  if (!authService) return reply.code(503).send({ error: 'Auth service unavailable' });
  const result = await authService.signup({ email: body.email, password: body.password, fullName: body.fullName });
  return reply.code(200).send(result);
}

export async function refreshHandler(
  fastify: FastifyInstance,
  _domain: AuthDomain,
  request: FastifyRequest,
  reply: FastifyReply
) {
  const body = refreshSchema.parse(request.body as any);
  const authService = (fastify as any).container?.authService;
  if (!authService) return reply.code(503).send({ error: 'Auth service unavailable' });
  const result = await authService.refresh({ refreshToken: body.refreshToken });
  return reply.code(200).send(result);
}

export async function recoverHandler(
  fastify: FastifyInstance,
  _domain: AuthDomain,
  request: FastifyRequest,
  reply: FastifyReply
) {
  const body = recoverSchema.parse(request.body as any);
  const authService = (fastify as any).container?.authService;
  if (!authService) return reply.code(503).send({ error: 'Auth service unavailable' });
  await authService.recover(body.email);
  return reply.code(200).send({ message: 'Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.' });
}
