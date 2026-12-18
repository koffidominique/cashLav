/**
 * Domain module barrel exports for simplified imports.
 * 
 * Usage examples:
 *   import { loginSchema, signupSchema } from '../src/domains';
 *   import { overviewQuerySchema } from '../src/domains';
 *   import { createTicketBodySchema } from '../src/domains';
 *   import { healthCheckSchema } from '../src/domains';
 *   import { createTicketRequestSchema } from '../src/domains';
 */
export * from './auth-domain.ts';
export * from './analytics-domain.ts';
export * from './stations-domain.ts';
export * from './tickets-domain.ts';
export * from './health-domain.ts';
export * from './auth-domain-register.ts';
export * from './analytics-domain-register.ts';
export * from './stations-domain-register.ts';
export * from './tickets-domain-register.ts';
export * from './health-domain-register.ts';
