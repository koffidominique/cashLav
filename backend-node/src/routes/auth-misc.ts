import { ZodError } from 'zod';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { AuthService } from '../modules/auth/auth-service.js';
import { NeonAuthClientError } from '../modules/auth/neon-auth-client.js';
import { readBearerToken } from '../modules/auth/token-verifier.js';

interface OnboardingBody {
  companyName?: string;
  stationName?: string;
  commune?: string;
  stationAddress?: string;
  stationPhone?: string;
  fullName?: string;
  pinCode?: string;
  accessToken?: string;
  refreshToken?: string;
}

export function registerAuthMiscRoutes(app: FastifyInstance, authService: AuthService): void {
  app.post(
    '/api/v1/auth/onboarding',
    {
      schema: {
        summary: 'Complete onboarding after email confirmation (tenant + first station)',
        body: {
          type: 'object',
          properties: {
            companyName: { type: 'string' },
            stationName: { type: 'string' },
            commune: { type: 'string' },
            stationAddress: { type: 'string' },
            stationPhone: { type: 'string' },
            fullName: { type: 'string' },
            pinCode: { type: 'string' },
            accessToken: { type: 'string' },
            refreshToken: { type: 'string' },
          },
          required: ['companyName', 'stationName', 'commune', 'accessToken', 'refreshToken'],
        },
        response: { default: { type: 'object', additionalProperties: true },
          200: {
            type: 'object',
            properties: {
              session: {
                type: 'object',
                properties: {
                  accessToken: { type: 'string' },
                  refreshToken: { type: 'string' },
                  expiresAt: { type: 'number' },
                  email: { type: 'string' },
                  tenantId: { type: 'string' },
                  stationId: { type: 'string' },
                  actorRole: { type: 'string' },
                },
              },
              error: { type: 'string' },
              code: { type: 'string' },
              requestId: { type: 'string' },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as OnboardingBody;
      try {
        const result = await authService.onboarding({
          companyName: body.companyName ?? '',
          stationName: body.stationName ?? '',
          commune: body.commune ?? '',
          stationAddress: body.stationAddress ?? '',
          stationPhone: body.stationPhone ?? '',
          fullName: body.fullName ?? '',
          pinCode: body.pinCode ?? '',
          accessToken: body.accessToken ?? '',
          refreshToken: body.refreshToken ?? '',
        });
        return reply.code(200).send(result);
      } catch (error) {
        request.log.error({
          errorName: error instanceof Error ? error.name : 'UnknownError',
          detail: error instanceof Error ? error.message : 'unknown',
        }, 'Onboarding failed');
        const message = error instanceof Error ? error.message : '';
        if (message === 'ONBOARDING_POLICY_NOT_CONFIGURED') return reply.code(503).send({ error: 'Politique d’inscription indisponible', code: message, requestId: request.id });
        const status = error instanceof ZodError || message === 'PIN_UNSUPPORTED' ? 400 : message === 'Onboarding access token could not be verified' ? 401 : message === 'No active ERP membership' ? 403 : 503;
        return reply.code(status).send({ error: status === 400 ? 'Données invalides ou code PIN non pris en charge' : 'Onboarding impossible', requestId: request.id, code: 'ONBOARDING_FAILED' });
      }
    },
  );

  app.post(
    '/api/v1/auth/recover',
    {
      schema: {
        summary: 'Request a password reset link via Neon Auth email actions',
        body: { type: 'object', properties: { email: { type: 'string' } }, required: ['email'] },
        response: { default: { type: 'object', additionalProperties: true }, 200: { type: 'object', properties: { message: { type: 'string' } }, required: ['message'] } },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as { email?: string };
      try {
        const result = await authService.recover(body.email ?? '');
        return reply.code(200).send(result);
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Recover failed');
        return reply.code(503).send({ error: 'Récupération impossible', requestId: request.id, code: 'RECOVER_FAILED' });
      }
    },
  );

  app.post(
    '/api/v1/auth/password',
    {
      preHandler: app.authenticate,
      schema: {
        summary: 'Reset password using a recovery token',
        security: [{ bearerAuth: [] }],
        body: { type: 'object', properties: { password: { type: 'string' }, refreshToken: { type: 'string' } }, required: ['password'] },
        response: { default: { type: 'object', additionalProperties: true },
          200: { type: 'object', properties: { success: { type: 'boolean' } }, required: ['success'] },
          401: { type: 'object', properties: { error: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'requestId'] },
          500: { type: 'object', properties: { error: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'requestId'] },
        },
      },
    },
    async (request, reply) => {
      try {
        const body = (request.body ?? {}) as { password?: string; refreshToken?: string };
        const token = body.refreshToken ?? readBearerToken(request.headers.authorization);
        if (!token) return reply.code(401).send({ error: 'Bearer token required', requestId: request.id });
        await authService.password(token, body.password ?? '');
        return reply.code(200).send({ success: true });
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Password reset failed');
        return reply.code(503).send({ error: 'Le mot de passe n’a pas pu être modifié', requestId: request.id, code: 'PASSWORD_RESET_FAILED' });
      }
    },
  );

  app.post(
    '/api/v1/auth/reset-password',
    {
      schema: {
        summary: 'Reset a password with a Better Auth recovery token',
        body: {
          type: 'object',
          properties: {
            token: { type: 'string' },
            password: { type: 'string' },
          },
          required: ['token', 'password'],
        },
        response: {
          200: { type: 'object', properties: { success: { type: 'boolean' } }, required: ['success'] },
          400: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' } }, required: ['error', 'code'] },
          401: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' } }, required: ['error', 'code'] },
          503: { type: 'object', properties: { error: { type: 'string' }, code: { type: 'string' } }, required: ['error', 'code'] },
        },
      },
    },
    async (request, reply) => {
      const body = (request.body ?? {}) as { token?: string; password?: string };
      try {
        await authService.resetPassword(body.token ?? '', body.password ?? '');
        return reply.code(200).send({ success: true });
      } catch (error) {
        request.log.error({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Password reset failed');
        if (error instanceof NeonAuthClientError && error.status >= 400 && error.status < 500) {
          return reply.code(400).send({ error: 'Lien de récupération invalide ou expiré', code: 'RESET_PASSWORD_FAILED' });
        }
        return reply.code(503).send({ error: 'Réinitialisation impossible', code: 'RESET_PASSWORD_UNAVAILABLE' });
      }
    },
  );

  app.post(
    '/api/v1/auth/logout',
    {
      preHandler: app.authenticate,
      schema: {
        summary: 'Log out the current session',
        security: [{ bearerAuth: [] }],
        response: { default: { type: 'object', additionalProperties: true },
          200: { type: 'object', properties: { success: { type: 'boolean' } }, required: ['success'] },
          401: { type: 'object', properties: { error: { type: 'string' }, requestId: { type: 'string' } }, required: ['error', 'requestId'] },
        },
      },
    },
    async (request, reply) => {
      const token = readBearerToken(request.headers.authorization);
      await authService.logout(token ?? undefined, request.identity?.expiresAt);
      return reply.code(200).send({ success: true });
    },
  );
}