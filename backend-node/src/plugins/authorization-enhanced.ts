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

/** Codes de déni standardisés */
const DENY_CODES: Record<string, string> = {
  TENANT_MISMATCH: 'TENANT_SCOPE_DENIED',
  STATION_MISMATCH: 'STATION_MISMATCH',
  PERMISSION_DENIED: 'PERMISSION_DENIED',
  UNKNOWN_ROLE: 'UNKNOWN_ROLE',
  INACTIVE: 'ACCOUNT_INACTIVE',
};

/**
 * Extended requireScope with enhanced logging and tenant/station extraction
 */
export async function requireScope(request: FastifyRequest, reply: FastifyReply): Promise<void> {
  const scoped = request as ScopedRequest;
  // Extract tenant ID from header, fail closed if missing
  const tenantHeader = request.headers['x-tenant-id'];
  const tenantId = typeof tenantHeader === 'string' ? tenantHeader : undefined;

  if (!tenantId) {
    await reply.code(403).send({
      error: 'Tenant scope required',
      code: 'TENANT_SCOPE_DENIED',
      requestId: request.id,
    });
    return;
  }

  // Extract station ID from header if present
  const stationHeader = request.headers['x-station-id'];
  const stationId = typeof stationHeader === 'string' ? stationHeader : undefined;

  scoped.tenantId = tenantId;
  scoped.stationId = stationId;

  // Log scope extraction
  request.log.debug({ tenantId, stationId }, 'Scope extracted from request headers');
}

/**
 * Extended requirePermission with enhanced authorization and logging
 */
export function requirePermission(repository: MembershipResolver, permission: Permission) {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<unknown> => {
    const scoped = request as ScopedRequest;
    const identity = request.identity as AuthenticatedIdentity | null;

    if (!identity) {
      return reply.code(401).send({
        error: 'Authentication required',
        requestId: request.id,
      });
    }

    // Extract tenant ID - prioritize scoped value, fall back to header
    const tenantHeader = request.headers['x-tenant-id'];
    const tenantId = scoped.tenantId || (typeof tenantHeader === 'string' ? tenantHeader : undefined);

    // Extract station ID - prioritize scoped value, fall back to header
    const stationHeader = request.headers['x-station-id'];
    const stationId = scoped.stationId || (typeof stationHeader === 'string' ? stationHeader : undefined);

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
      return reply.code(503).send({
        error: 'Authorization service unavailable',
        requestId: request.id,
      });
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
      request.log.warn(
        { decision, actor, permission },
        'Authorization denied',
      );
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

/**
 * Manager role restrictions - managers cannot manage superadmin/owner resources
 */
export function restrictManager(actor: ActorMembership): boolean {
  // Managers cannot manage SUPERADMIN or OWNER resources
  if (actor.role !== 'MANAGER') return true; // Not a manager, allow

  // Managers are confined to their tenant
  if (!actor.tenantId) return false;

  // Managers cannot perform owner/superadmin actions
  return false;
}

/**
 * Audit log middleware - logs sensitive operations
 */
export function auditLog() {
  return async (request: FastifyRequest, reply: FastifyReply): Promise<void> => {
    // Only log sensitive operations (POST, PUT, DELETE on critical resources)
    const sensitiveMethods = ['POST', 'PUT', 'DELETE'];
    const sensitivePaths = [
      '/api/v1/tickets',
      '/api/v1/customers',
      '/api/v1/vehicles',
      '/api/v1/services',
      '/api/v1/subscriptions',
      '/api/v1/support/tickets',
    ];

    if (sensitiveMethods.includes(request.method as string) && sensitivePaths.some((p) => request.url.startsWith(p))) {
      request.log.info({
        method: request.method,
        url: request.url,
        tenantId: (request as any).tenantId,
        userRole: (request as any).userRole,
        requestId: request.id,
      }, 'Sensitive operation logged');
    }
  };
}
