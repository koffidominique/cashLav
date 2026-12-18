import { withCashWorkspace } from './cash-workspace.js';
import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import { normalizeDenominations } from '../modules/cash/cash-errors.js';
import type {
  CashCloseCommand,
  CashPayoutsCommand,
} from '../modules/cash/cash-types.js';
import {
  cashCloseSchema,
  cashPayoutsSchema,
} from '../schemas/cash.js';
import { requireCashPayout } from './cash-support.js';
import { requirePermission, requireScope } from '../plugins/authorization.js';
import {
  databaseUnavailable,
  idempotencyKey,
  operatorName,
  parseBody,
  scopeMismatch,
  requireCashStation,
  sendCashError,
  type ScopedRequest,
} from './cash-support.js';

export function registerCashPayoutCloseRoutes(app: FastifyInstance, container: Container, prefix: string): void {
  const service = () => container.cashService;

  app.post(`${prefix}/washer-payouts`, {
    preHandler: [app.authenticate, requireScope, requireCashStation, requireCashPayout(container.memberships)],
  }, async (request, reply) => {
    const scoped = request as unknown as ScopedRequest;
    const body = parseBody(cashPayoutsSchema, request.body, request, reply);
    if (!body) return;
    const mismatch = scopeMismatch(body, scoped);
    if (mismatch) return reply.code(403).send({ error: 'Scope mismatch', code: mismatch, requestId: request.id });
    if (!service()) return databaseUnavailable(reply);
    const command: CashPayoutsCommand = {
      tenantId: scoped.tenantId,
      stationId: scoped.stationId,
      payouts: body.payouts,
      note: body.note,
      operatorName: operatorName(request),
      idempotencyKey: idempotencyKey(request),
    };
    try {
      return reply.code(200).send(await withCashWorkspace(container, scoped, await service()!.payouts(command)));
    } catch (error) {
      return sendCashError(reply, error, request.id);
    }
  });

  app.post(`${prefix}/close`, {
    preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'cash.close')],
  }, async (request, reply) => {
    const scoped = request as unknown as ScopedRequest;
    const body = parseBody(cashCloseSchema, request.body, request, reply);
    if (!body) return;
    const mismatch = scopeMismatch(body, scoped);
    if (mismatch) return reply.code(403).send({ error: 'Scope mismatch', code: mismatch, requestId: request.id });
    if (!service()) return databaseUnavailable(reply);
    const command: CashCloseCommand = {
      tenantId: scoped.tenantId,
      stationId: scoped.stationId,
      countedCashFCFA: body.countedCashFCFA,
      denominations: body.denominations ? normalizeDenominations(body.denominations) : undefined,
      operatorName: operatorName(request),
      idempotencyKey: idempotencyKey(request),
    };
    try {
      return reply.code(200).send(await withCashWorkspace(container, scoped, await service()!.close(command)));
    } catch (error) {
      return sendCashError(reply, error, request.id);
    }
  });
}