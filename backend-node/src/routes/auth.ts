import type { FastifyInstance } from 'fastify';
import type { AuthService } from '../modules/auth/auth-service.js';
import { registerAuthCredentialRoutes } from './auth-credentials.js';
import { registerAuthMiscRoutes } from './auth-misc.js';
import { registerAuthSessionRoutes } from './auth-session.js';

export function registerAuthRoutes(app: FastifyInstance, authService: AuthService): void {
  registerAuthSessionRoutes(app, authService);
  registerAuthCredentialRoutes(app, authService);
  registerAuthMiscRoutes(app, authService);
}