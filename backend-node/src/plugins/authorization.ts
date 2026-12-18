import type { FastifyReply, FastifyRequest } from 'fastify';
import type { AuthenticatedIdentity } from '../modules/auth/token-verifier.js';
import type { MembershipResolver } from '../modules/auth/membership-repository.js';
import { authorize, type ActorMembership, type Permission } from '../modules/authorization/rbac.js';
import type { ActiveMembership } from '../modules/auth/membership-repository.js';

interface ScopedRequest extends FastifyRequest {
  tenantId?: string | undefined;
  stationId?: string | undefined;
  membership?: ActiveMembership;
}

const DENY_CODES: Record<string, string> = {
  TENANT_MISMATCH: 'TENANT_SCOPE_DENIED',
  STATION_MISMATCH: 'STATION_MISMATCH',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
};

function headerString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

/**
 * Enforces the tenant header and exposes the resolved scope on the request.
 * Missing tenant headers fail closed with TENANT_SCOPE_DENIED; station headers
 * are intentionally not UUID-validated so guard order stays predictable.
 */
export async function requireScope(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const scoped = request as ScopedRequest;
  const tenantId = headerString(request.headers['x-tenant-id']);
  const stationId = headerString(request.headers['x-station-id']);

  if (!tenantId) {
    await reply.code(403).send({
      error: 'Tenant scope required',
      code: 'TENANT_SCOPE_DENIED',
      requestId: request.id,
    });
    return;
  }

  scoped.tenantId = tenantId;
  scoped.stationId = stationId;
  if (request.requestContext) {
    request.requestContext.tenantId = tenantId;
    if (stationId) request.requestContext.stationId = stationId;
  }
}

/**
 * Loads the authoritative active membership for the request subject and checks
 * the requested permission against the resolved tenant/station scope.
 * JWT claims and client-supplied roles are never accepted as authorization
 * input. Denials keep their existing machine-readable codes.
 */
export function requirePermission(repository: MembershipResolver, permission: Permission) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    const scoped = request as ScopedRequest;
    const identity = request.identity as AuthenticatedIdentity | null;

    if (!identity) {
      return reply.code(401).send({ error: 'Authentication required', requestId: request.id });
    }

    const tenantId = scoped.tenantId ?? headerString(request.headers['x-tenant-id']);
    const stationId = scoped.stationId ?? headerString(request.headers['x-station-id']);
    scoped.tenantId = tenantId;
    scoped.stationId = stationId;

    let memberships: ActiveMembership[];
    try {
      memberships = await repository.listActiveMemberships(identity.subject);
    } catch (error) {
      request.log.error(
        { errorName: error instanceof Error ? error.name : 'UnknownError' },
        'Authorization membership lookup failed',
      );
      return reply.code(503).send({ error: 'Authorization service unavailable', requestId: request.id });
    }

    const membership = memberships.find((candidate) => candidate.tenantId === tenantId);
    if (!membership) {
      return reply.code(403).send({
        error: 'No active membership for tenant',
        code: 'TENANT_SCOPE_DENIED',
        requestId: request.id,
      });
    }

    const actor: ActorMembership = {
      userId: identity.subject,
      tenantId: membership.tenantId,
      stationIds: membership.stationIds,
      role: membership.role,
      active: true,
      permissions: membership.permissions,
    };

    const decision = authorize(actor, permission, {
      tenantId: tenantId ?? membership.tenantId,
      ...(stationId ? { stationId } : {}),
    });

    if (!decision.allowed) {
      return reply.code(403).send({
        error: 'Access denied',
        code: DENY_CODES[decision.reason] ?? 'ACCESS_DENIED',
        requestId: request.id,
      });
    }

    scoped.membership = membership;
    if (request.requestContext) {
      request.requestContext.userId = actor.userId;
      request.requestContext.userRole = actor.role;
      request.requestContext.tenantId = tenantId ?? membership.tenantId;
      if (stationId) request.requestContext.stationId = stationId;
    }
    return undefined;
  };
}