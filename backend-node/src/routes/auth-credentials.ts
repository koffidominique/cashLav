import type { FastifyInstance } from 'fastify';
import { AuthService } from '../modules/auth/auth-service.js';
import { NeonAuthClientError } from '../modules/auth/neon-auth-client.js';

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
        response: {
          200: { type: 'object', properties: { session: { type: 'object', additionalProperties: true } }, required: ['session'] },
          401: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'code'] },
          403: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'code'] },
          503: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'code'] },
        },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as SessionBody;
      try {
        const result = await authService.login({ email: body.email ?? '', password: body.password ?? '' });
        return reply.code(200).send(result);
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Login failed');
        const denied = error instanceof NeonAuthClientError && error.status >= 400 && error.status < 500;
        const noMembership = error instanceof Error && error.message === 'No active ERP membership';
        return reply.code(noMembership ? 403 : denied ? 401 : 503).send({ error: noMembership ? 'Aucune adhésion active' : denied ? 'Identifiants invalides' : 'Service d’authentification indisponible', requestId: request.id, code: noMembership ? 'NO_ACTIVE_MEMBERSHIP' : 'LOGIN_FAILED' });
      }
    },
  );

  app.post(
    '/api/v1/auth/signup',
    {
      schema: {
        summary: 'Create a new Neon Auth user account',
        body: { type: 'object', properties: { email: { type: 'string' }, password: { type: 'string' }, fullName: { type: 'string' } }, required: ['email', 'password', 'fullName'] },
        response: { default: { type: 'object', additionalProperties: true }, 200: { type: 'object', properties: { message: { type: 'string' }, pendingEmailConfirmation: { type: 'boolean' }, accessToken: { type: 'string' }, refreshToken: { type: 'string' } }, required: ['message', 'pendingEmailConfirmation'] } },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as SessionBody;
      try {
        const result = await authService.signup({ email: body.email ?? '', password: body.password ?? '', fullName: body.fullName ?? '' });
        return reply.code(200).send(result);
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Signup failed');
        const invalid = error instanceof NeonAuthClientError && error.status >= 400 && error.status < 500;
        return reply.code(invalid ? 400 : 503).send({ error: invalid ? 'Inscription refusée' : 'Service d’authentification indisponible', requestId: request.id, code: 'SIGNUP_FAILED' });
      }
    },
  );

  app.post(
    '/api/v1/auth/refresh',
    {
      schema: {
        summary: 'Refresh an expired access token using the refresh token',
        body: { type: 'object', properties: { refreshToken: { type: 'string' } }, required: ['refreshToken'] },
        response: {
          200: { type: 'object', properties: { session: { type: 'object', additionalProperties: true } }, required: ['session'] },
          401: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'code'] },
          403: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'code'] },
          503: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'code'] },
        },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as SessionBody;
      try {
        const result = await authService.refresh({ refreshToken: body.refreshToken ?? '' });
        return reply.code(200).send(result);
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Refresh failed');
        const denied = error instanceof NeonAuthClientError && error.status >= 400 && error.status < 500;
        const noMembership = error instanceof Error && error.message === 'No active ERP membership';
        return reply.code(noMembership ? 403 : denied ? 401 : 503).send({ error: noMembership ? 'Aucune adhésion active' : denied ? 'Session invalide' : 'Service d’authentification indisponible', requestId: request.id, code: noMembership ? 'NO_ACTIVE_MEMBERSHIP' : 'REFRESH_FAILED' });
      }
    },
  );
}