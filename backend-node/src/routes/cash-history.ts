import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import type { CashHistoryQuery } from '../modules/cash/cash-types.js';
import { cashHistoryQuerySchema } from '../schemas/cash.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';
import {
  databaseUnavailable,
  parseBody,
  sendCashError,
  type ScopedRequest,
} from './cash-support.js';

export function registerCashHistoryRoutes(app: FastifyInstance, container: Container, prefix: string): void {
  app.get(`${prefix}/closures-history`, {
    preHandler: [app.authenticate, requireScope, requirePermission(container.memberships, 'cash.view')],
  }, async (request, reply) => {
    const scoped = request as unknown as ScopedRequest;
    const query = parseBody(cashHistoryQuerySchema, request.query, request, reply);
    if (!query) return;
    if (!container.cashService) return databaseUnavailable(reply);
    const membership = scoped.membership;
    const historyQuery: CashHistoryQuery = {
      tenantId: scoped.tenantId,
      stationId: query.stationId,
      stationIds: membership?.stationIds ?? [],
      role: membership?.role ?? 'CASHIER',
      dateFrom: query.dateFrom,
      dateTo: query.dateTo,
      status: query.status,
      onlyVariance: query.onlyVariance,
    };
    try {
      return reply.code(200).send(await container.cashService.history(historyQuery));
    } catch (error) {
      return sendCashError(reply, error, request.id);
    }
  });
}