import { withCashWorkspace } from './cash-workspace.js';
import type { FastifyInstance } from 'fastify';
import type { Container } from '../container.js';
import type {
  CashExpenseCommand,
  CashOpenCommand,
  CashPaymentCommand,
  CashRefundCommand,
} from '../modules/cash/cash-types.js';
import {
  cashExpenseSchema,
  cashOpenSchema,
  cashPaymentSchema,
  cashRefundSchema,
} from '../schemas/cash.js';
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

export function registerCashMutationRoutes(app: FastifyInstance, container: Container, prefix: string): void {
  const service = () => container.cashService;

  app.post(`${prefix}/open`, {
    preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'cash.open')],
  }, async (request, reply) => {
    const scoped = request as unknown as ScopedRequest;
    const body = parseBody(cashOpenSchema, request.body, request, reply);
    if (!body) return;
    const mismatch = scopeMismatch(body, scoped);
    if (mismatch) return reply.code(403).send({ error: 'Scope mismatch', code: mismatch, requestId: request.id });
    if (!service()) return databaseUnavailable(reply);
    const command: CashOpenCommand = {
      tenantId: scoped.tenantId,
      stationId: scoped.stationId,
      openingFloatFCFA: body.openingFloatFCFA,
      operatorName: operatorName(request),
      idempotencyKey: idempotencyKey(request),
    };
    try {
      return reply.code(200).send(await withCashWorkspace(container, scoped, await service()!.open(command)));
    } catch (error) {
      return sendCashError(reply, error, request.id);
    }
  });

  app.post(`${prefix}/payments`, {
    preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'cash.collect')],
  }, async (request, reply) => {
    const scoped = request as unknown as ScopedRequest;
    const body = parseBody(cashPaymentSchema, request.body, request, reply);
    if (!body) return;
    const mismatch = scopeMismatch(body, scoped);
    if (mismatch) return reply.code(403).send({ error: 'Scope mismatch', code: mismatch, requestId: request.id });
    if (!service()) return databaseUnavailable(reply);
    const command: CashPaymentCommand = {
      tenantId: scoped.tenantId,
      stationId: scoped.stationId,
      ticketId: body.ticketId,
      cashReceivedFCFA: body.cashReceivedFCFA,
      operatorName: operatorName(request),
      idempotencyKey: idempotencyKey(request),
    };
    try {
      return reply.code(200).send(await withCashWorkspace(container, scoped, await service()!.payment(command)));
    } catch (error) {
      return sendCashError(reply, error, request.id);
    }
  });

  app.post(`${prefix}/refunds`, {
    preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'cash.refund')],
  }, async (request, reply) => {
    const scoped = request as unknown as ScopedRequest;
    const body = parseBody(cashRefundSchema, request.body, request, reply);
    if (!body) return;
    const mismatch = scopeMismatch(body, scoped);
    if (mismatch) return reply.code(403).send({ error: 'Scope mismatch', code: mismatch, requestId: request.id });
    if (!service()) return databaseUnavailable(reply);
    const command: CashRefundCommand = {
      tenantId: scoped.tenantId,
      stationId: scoped.stationId,
      parentEntryId: body.parentEntryId,
      amountFCFA: body.amountFCFA,
      reason: body.reason,
      operatorName: operatorName(request),
      idempotencyKey: idempotencyKey(request),
    };
    try {
      return reply.code(200).send(await withCashWorkspace(container, scoped, await service()!.refund(command)));
    } catch (error) {
      return sendCashError(reply, error, request.id);
    }
  });

  app.post(`${prefix}/expenses`, {
    preHandler: [app.authenticate, requireScope, requireCashStation, requirePermission(container.memberships, 'cash.expense.create')],
  }, async (request, reply) => {
    const scoped = request as unknown as ScopedRequest;
    const body = parseBody(cashExpenseSchema, request.body, request, reply);
    if (!body) return;
    const mismatch = scopeMismatch(body, scoped);
    if (mismatch) return reply.code(403).send({ error: 'Scope mismatch', code: mismatch, requestId: request.id });
    if (!service()) return databaseUnavailable(reply);
    const command: CashExpenseCommand = {
      tenantId: scoped.tenantId,
      stationId: scoped.stationId,
      category: body.category,
      description: body.description,
      amountFCFA: body.amountFCFA,
      washerId: body.washerId,
      operatorName: operatorName(request),
      idempotencyKey: idempotencyKey(request),
    };
    try {
      return reply.code(200).send(await withCashWorkspace(container, scoped, await service()!.expense(command)));
    } catch (error) {
      return sendCashError(reply, error, request.id);
    }
  });
}