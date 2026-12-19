import { Counter, Histogram, Registry, collectDefaultMetrics } from 'prom-client';

const registry = new Registry();
collectDefaultMetrics({ register: registry, prefix: 'servlavauto_' });

export const entitlementsRequestDuration = new Histogram({
  name: 'servlavauto_entitlements_request_duration_seconds',
  help: 'Duration of entitlements requests in seconds',
  labelNames: ['tenant_id', 'cache_hit'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1],
  registers: [registry],
});

export const entitlementsCacheHits = new Counter({
  name: 'servlavauto_entitlements_cache_hits_total',
  help: 'Total number of entitlements cache hits',
  labelNames: ['tenant_id'],
  registers: [registry],
});

export const entitlementsCacheMisses = new Counter({
  name: 'servlavauto_entitlements_cache_misses_total',
  help: 'Total number of entitlements cache misses',
  labelNames: ['tenant_id'],
  registers: [registry],
});

export const entitlementsOverrideGauge = new Histogram({
  name: 'servlavauto_entitlements_override_count',
  help: 'Number of active overrides per tenant',
  labelNames: ['tenant_id'],
  buckets: [0, 1, 2, 5, 10],
  registers: [registry],
});

export function getRegistry(): Registry {
  return registry;
}

export { registry };
