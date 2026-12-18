import type { Database as DrizzleDatabase } from "../../config/database.js";
import { AnalyticsRepository } from "../../repositories/analytics-repository.js";
import type { ActorMembership } from "../authorization/rbac.js";
import {
  queryCategoryMix,
  queryDailyRevenue,
  queryStationComparison,
  queryWasherLeaderboard,
} from "./analytics-queries.js";
import {
  AnalyticsScopeError,
  type AnalyticsOverviewPayload,
  type AnalyticsQuery,
} from "./analytics-types.js";

export {
  AnalyticsScopeError,
  type AnalyticsOverviewPayload,
  type AnalyticsQuery,
} from "./analytics-types.js";

const PERIOD_DAYS: Record<string, number | undefined> = {
  today: 0,
  "7d": 6,
  "30d": 29,
};

/**
 * Server-computed authoritative analytics.
 * All amounts stay strict FCFA integers; every query is tenant-scoped and,
 * unless OWNER cross-station access is granted, station-scoped too.
 */
export class AnalyticsService {
  constructor(
    private readonly db: DrizzleDatabase,
    private readonly repository: AnalyticsRepository,
  ) {}

  async overview(
    query: AnalyticsQuery,
    actor: ActorMembership,
  ): Promise<AnalyticsOverviewPayload> {
    const period =
      query.period && query.period in PERIOD_DAYS ? query.period : "today";
    const days = PERIOD_DAYS[period] ?? 0;
    const from = new Date();
    from.setUTCHours(0, 0, 0, 0);
    from.setUTCDate(from.getUTCDate() - days);

    let stationFilter: readonly string[] = query.stationId ? [query.stationId] : actor.stationIds;
    let scope: "station" | "tenant" = "station";
    if (query.stationParam === "ALL") {
      if (actor.role !== "OWNER" && actor.role !== "SUPERADMIN") {
        throw new AnalyticsScopeError(
          "Accès inter-stations réservé au propriétaire de l'entreprise",
        );
      }
      scope = "tenant";
      stationFilter = actor.stationIds;
    }

    const generatedAt = new Date().toISOString();
    const kpis = await this.repository.collectKpis(
      query.tenantId,
      stationFilter,
      from,
    );
    const [dailyRevenueSeries, categoryMix, washerLeaderboard, stationComparison] =
      await Promise.all([
        queryDailyRevenue(this.db, query.tenantId, stationFilter, from),
        queryCategoryMix(
          this.db,
          query.tenantId,
          stationFilter,
          from,
          kpis.generatedRevenueFCFA,
        ),
        queryWasherLeaderboard(this.db, query.tenantId, stationFilter, from),
        queryStationComparison(this.db, query.tenantId, stationFilter, from),
      ]);

    return {
      scope,
      period,
      ...(scope === "station" && query.stationId ? { stationId: query.stationId } : {}),
      generatedAt,
      kpis,
      dailyRevenueSeries,
      categoryMix,
      washerLeaderboard,
      stationComparison,
    };
  }
}
