import { AsyncLocalStorage } from 'node:async_hooks';

export interface RequestContext {
  tenantId: string | null;
  stationId: string | null;
  userId: string | null;
  userRole: string | null;
  requestId: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

const contextStore = new AsyncLocalStorage<RequestContext>();

export function getRequestContext(): RequestContext | undefined {
  return contextStore.getStore();
}

export function getRequiredTenantId(): string {
  const ctx = getRequestContext();
  if (!ctx || !ctx.tenantId) {
    throw new Error('Tenant ID required in request context');
  }
  return ctx.tenantId;
}

export function runWithContext<T>(context: RequestContext, fn: () => T): T {
  return contextStore.run(context, fn);
}

export function createRequestContext(partial: Partial<RequestContext> & { requestId: string }): RequestContext {
  return {
    tenantId: partial.tenantId ?? null,
    stationId: partial.stationId ?? null,
    userId: partial.userId ?? null,
    userRole: partial.userRole ?? null,
    requestId: partial.requestId,
    ipAddress: partial.ipAddress ?? null,
    userAgent: partial.userAgent ?? null,
  };
}
