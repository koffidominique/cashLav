import type { FastifyReply, FastifyRequest } from 'fastify';
import type { ActiveMembership, MembershipResolver } from '../modules/auth/membership-repository.js';
import { authorize } from '../modules/authorization/rbac.js';
import { CashError } from '../modules/cash/cash-errors.js';

export interface ScopedRequest extends FastifyRequest {
  tenantId: string;
  stationId: string;
  membership?: ActiveMembership;
}

export function idempotencyKey(request: FastifyRequest): string | undefined {
  const value = request.headers['idempotency-key'] ?? request.headers['x-idempotency-key'];
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

export function operatorName(request: FastifyRequest): string {
  const identity = request.identity;
  return identity?.email ?? identity?.subject ?? 'system';
}

export function parseBody<T>(
  schema: { safeParse: (value: unknown) => { success: boolean; data?: T; error?: { issues: unknown } } },
  source: unknown,
  request: FastifyRequest,
  reply: FastifyReply,
): T | null {
  const parsed = schema.safeParse(source);
  if (!parsed.success) {
    reply.code(400).send({
      error: 'Invalid request body',
      code: 'VALIDATION_ERROR',
      details: parsed.error?.issues ?? [],
      requestId: request.id,
    });
    return null;
  }
  return parsed.data as T;
}

export function scopeMismatch(
  body: { tenantId?: string | undefined; stationId?: string | undefined },
  scoped: ScopedRequest,
): string | null {
  if (body.tenantId && body.tenantId !== scoped.tenantId) return 'TENANT_SCOPE_DENIED';
  if (
    body.stationId &&
    body.stationId !== scoped.stationId
  ) {
    return 'STATION_MISMATCH';
  }
  return null;
}

export function sendCashError(reply: FastifyReply, error: unknown, requestId: string): FastifyReply {
  if (error instanceof CashError) {
    return reply.code(error.statusCode).send({
      error: error.message,
      code: error.code,
      details: error.details,
      requestId,
    });
  }
  // Drizzle wraps PostgreSQL errors in `cause`; do not treat unrelated
  // database failures as business conflicts or disclose their details.
  let databaseError: unknown = error;
  for (let depth = 0; depth < 4 && databaseError && typeof databaseError === 'object'; depth++) {
    const current = databaseError as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (current.code === '23505' && current.constraint === 'uq_cash_session_open') {
      return reply.code(409).send({
        error: 'Une session de caisse est déjà ouverte pour cette station',
        code: 'CASH_SESSION_ALREADY_OPEN', requestId,
      });
    }
    databaseError = current.cause;
  }
  return reply.code(503).send({
    error: 'Cash service unavailable',
    code: 'DATABASE_UNAVAILABLE',
    requestId,
  });
}

export function databaseUnavailable(reply: FastifyReply): FastifyReply {
  return reply.code(503).send({
    error: 'Database unavailable',
    code: 'DATABASE_UNAVAILABLE',
  });
}

export function requireCashPayout(memberships: MembershipResolver) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    const scoped = request as unknown as ScopedRequest;
    const identity = request.identity;
    if (!identity) {
      return reply.code(401).send({ error: 'Authentication required', requestId: request.id });
    }
    const tenantId = scoped.tenantId ?? String(request.headers['x-tenant-id'] ?? '');
    const stationId = scoped.stationId ?? String(request.headers['x-station-id'] ?? '');
    scoped.tenantId = tenantId;
    scoped.stationId = stationId;
    let list;
    try {
      list = await memberships.listActiveMemberships(identity.subject);
    } catch {
      return reply.code(503).send({ error: 'Authorization service unavailable', requestId: request.id });
    }
    const membership = list.find((candidate) => candidate.tenantId === tenantId);
    if (!membership) {
      return reply.code(403).send({ error: 'No active membership for tenant', code: 'TENANT_SCOPE_DENIED', requestId: request.id });
    }
    const actor = {
      userId: identity.subject,
      tenantId: membership.tenantId,
      stationIds: membership.stationIds,
      role: membership.role,
      active: true,
      permissions: membership.permissions,
    };
    const scope = { tenantId, ...(stationId ? { stationId } : {}) };
    const payout = authorize(actor, 'cash.payout', scope);
    const close = authorize(actor, 'cash.close', scope);
    if (!payout.allowed && !close.allowed) {
      const denied = payout.reason === 'TENANT_MISMATCH' || close.reason === 'TENANT_MISMATCH'
        ? 'TENANT_SCOPE_DENIED'
        : payout.reason === 'STATION_MISMATCH' || close.reason === 'STATION_MISMATCH'
          ? 'STATION_MISMATCH'
          : 'PERMISSION_DENIED';
      return reply.code(403).send({ error: 'Access denied', code: denied, requestId: request.id });
    }
    scoped.membership = membership;
    return undefined;
  };
}
export async function requireCashStation(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  if (!(request as unknown as ScopedRequest).stationId) {
    await reply.code(403).send({ error: 'Station scope required', code: 'STATION_MISMATCH', requestId: request.id });
  }
}
