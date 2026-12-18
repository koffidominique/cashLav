import type { FastifyInstance } from 'fastify';
import { AuthService } from '../modules/auth/auth-service.js';

interface SessionBody {
  email?: string;
  password?: string;
  fullName?: string;
  refreshToken?: string;
}

export function registerAuthCredentialRoutes(app: FastifyInstance, authService: AuthService): void {
  app.post(
    '/api/v1/auth/login',
    {
      schema: {
        summary: 'Authenticate with email and password via Neon Auth',
        body: { type: 'object', properties: { email: { type: 'string' }, password: { type: 'string' } }, required: ['email', 'password'] },
        response: { 200: { type: 'object', properties: { session: { type: 'object' } }, required: ['session'] } },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as SessionBody;
      try {
        const result = await authService.login({ email: body.email ?? '', password: body.password ?? '' });
        return reply.code(200).send(result);
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Login failed');
        return reply.code(200).send({ error: error instanceof Error ? error.message : 'Login failed', requestId: request.id, code: 'LOGIN_FAILED' });
      }
    },
  );

  app.post(
    '/api/v1/auth/signup',
    {
      schema: {
        summary: 'Create a new Neon Auth user account',
        body: { type: 'object', properties: { email: { type: 'string' }, password: { type: 'string' }, fullName: { type: 'string' } }, required: ['email', 'password', 'fullName'] },
        response: { 200: { type: 'object', properties: { message: { type: 'string' }, pendingEmailConfirmation: { type: 'boolean' } }, required: ['message', 'pendingEmailConfirmation'] } },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as SessionBody;
      try {
        const result = await authService.signup({ email: body.email ?? '', password: body.password ?? '', fullName: body.fullName ?? '' });
        return reply.code(200).send(result);
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Signup failed');
        return reply.code(200).send({ error: error instanceof Error ? error.message : 'Signup failed', requestId: request.id, code: 'SIGNUP_FAILED' });
      }
    },
  );

  app.post(
    '/api/v1/auth/refresh',
    {
      schema: {
        summary: 'Refresh an expired access token using the refresh token',
        body: { type: 'object', properties: { refreshToken: { type: 'string' } }, required: ['refreshToken'] },
        response: { 200: { type: 'object', properties: { session: { type: 'object' } }, required: ['session'] } },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as SessionBody;
      try {
        const result = await authService.refresh({ refreshToken: body.refreshToken ?? '' });
        return reply.code(200).send(result);
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Refresh failed');
        return reply.code(200).send({ error: error instanceof Error ? error.message : 'Refresh failed', requestId: request.id, code: 'REFRESH_FAILED' });
      }
    },
  );
}