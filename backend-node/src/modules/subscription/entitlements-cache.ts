import { Redis } from 'ioredis';

export interface PlanEntitlements {
  maxStations: number;
  maxWashers: number;
  maxManagers: number;
  allowCrossStationAnalytics: boolean;
  allowInventoryModule: boolean;
  allowLoyaltyCRM: boolean;
  allowCompensatingRefunds: boolean;
  allowAdvancedPlanning: boolean;
  allowAdvancedReports: boolean;
  allowExportCSV: boolean;
  allowExportPDF: boolean;
  allowPrioritySupport: boolean;
  allowAdvancedCash: boolean;
  allowMultiStationComparison: boolean;
  allowAdvancedAnalytics: boolean;
  maxHistoryDaysCash: number;
  maxHistoryDaysTickets: number;
}

export interface EntitlementsCache {
  get(tenantId: string): Promise<PlanEntitlements | null>;
  set(tenantId: string, entitlements: PlanEntitlements, ttlSeconds?: number): Promise<void>;
  invalidate(tenantId: string): Promise<void>;
}

const DEFAULT_TTL_SECONDS = 10 * 60;
const CACHE_KEY_PREFIX = 'entitlements:';

function cacheKey(tenantId: string): string {
  return `${CACHE_KEY_PREFIX}${tenantId}`;
}

export function createEntitlementsCache(redisUrl: string | null): EntitlementsCache {
  let client: Redis | null = null;

  if (redisUrl) {
    client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1,
      connectTimeout: 1000,
    });
    void client.connect().catch(() => {
      client = null;
    });
  }

  return {
    async get(tenantId: string): Promise<PlanEntitlements | null> {
      if (!client) return null;
      try {
        const raw = await client.get(cacheKey(tenantId));
        if (!raw) return null;
        return JSON.parse(raw) as PlanEntitlements;
      } catch {
        return null;
      }
    },

    async set(
      tenantId: string,
      entitlements: PlanEntitlements,
      ttlSeconds: number = DEFAULT_TTL_SECONDS,
    ): Promise<void> {
      if (!client) return;
      await client.set(cacheKey(tenantId), JSON.stringify(entitlements), 'EX', ttlSeconds);
    },

    async invalidate(tenantId: string): Promise<void> {
      if (!client) return;
      await client.del(cacheKey(tenantId));
    },
  };
}

export default createEntitlementsCache;
