import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { registerCashHistoryRoutes } from './cash-history.js';
import { registerCashMutationRoutes } from './cash-mutations.js';
import { registerCashPayoutCloseRoutes } from './cash-payouts-close.js';

export function registerCashRoutes(app: FastifyInstance, container: Container): void {
  for (const prefix of ['/api/v1/app/cash', '/api/v1/cash']) {
    registerCashMutationRoutes(app, container, prefix);
    registerCashPayoutCloseRoutes(app, container, prefix);
    registerCashHistoryRoutes(app, container, prefix);
  }
}