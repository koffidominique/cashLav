import { sql } from "drizzle-orm";
import type { Database as DrizzleDatabase } from "../../config/database.js";
import type { ActorMembership } from "../authorization/rbac.js";

export interface AnalyticsQuery {
  tenantId: string;
  stationId?: string | undefined;
  stationParam?: string | undefined;
  period?: string | undefined;
}

export interface AnalyticsOverviewPayload {
  scope: "station" | "tenant";
  period: string;
  stationId?: string;
  generatedAt: string;
  kpis: {
    generatedRevenueFCFA: number;
    cashCollectedFCFA: number;
    refundedFCFA: number;
    expensesFCFA: number;
    netCashResultFCFA: number;
    washerCommissionsFCFA: number;
    estimatedMarginFCFA: number;
    paidTicketsCount: number;
    avgTicketFCFA: number;
    activeBaysCount: number;
    totalBaysCount: number;
    waitingQueueCount: number;
    readyToPayCount: number;
    openDrawerTheoreticalFCFA: number | null;
  };
  dailyRevenueSeries: Array<{
    dateISO: string;
    label: string;
    grossRevenueFCFA: number;
    washCount: number;
    netRevenueFCFA: number;
  }>;
  categoryMix: Array<{
    category: string | null;
    count: number;
    revenueFCFA: number;
    sharePercent: number;
  }>;
  washerLeaderboard: Array<{
    washerId: string;
    fullName: string;
    stationName: string;
    washCount: number;
    generatedRevenueFCFA: number;
    commissionsFCFA: number;
  }>;
  stationComparison: Array<{
    stationId: string;
    stationName: string;
    commune: string;
    washCount: number;
    cashInFCFA: number;
    totalBays: number;
    activeBays: number;
    cashSessionOpen: boolean;
  }>;
}

const PERIOD_DAYS: Record<string, number | undefined> = {
  today: 0,
  "7d": 6,
  "30d": 29,
};

/**
 * Server-computed authoritative analytics, ported from the Go handler.
 * All amounts stay strict FCFA integers; every query is tenant-scoped and,
 * unless OWNER cross-station access is granted, station-scoped too.
 */
export class AnalyticsService {
  constructor(private readonly db: DrizzleDatabase) {}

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

    // Cross-station (ALL) is reserved to OWNER/SUPERADMIN, matching Go.
    let stationFilter: string | null = query.stationId ?? null;
    let scope: "station" | "tenant" = "station";
    if (query.stationParam === "ALL") {
      if (actor.role !== "OWNER" && actor.role !== "SUPERADMIN") {
        throw new AnalyticsScopeError(
          "Accès inter-stations réservé au propriétaire de l'entreprise",
        );
      }
      scope = "tenant";
      stationFilter = null;
    }

    const generatedAt = new Date().toISOString();
    const kpis = await this.computeKpis(query.tenantId, stationFilter, from);
    const dailyRevenueSeries = await this.computeDailyRevenue(
      query.tenantId,
      stationFilter,
      from,
    );
    const categoryMix = await this.computeCategoryMix(
      query.tenantId,
      stationFilter,
      from,
      kpis.generatedRevenueFCFA,
    );
    const washerLeaderboard = await this.computeWashers(
      query.tenantId,
      stationFilter,
      from,
    );
    const stationComparison = await this.computeStations(
      query.tenantId,
      stationFilter,
      from,
    );

    return {
      scope,
      period,
      ...(stationFilter ? { stationId: stationFilter } : {}),
      generatedAt,
      kpis,
      dailyRevenueSeries,
      categoryMix,
      washerLeaderboard,
      stationComparison,
    };
  }

  private async computeKpis(
    tenantId: string,
    stationFilter: string | null,
    from: Date,
  ): Promise<AnalyticsOverviewPayload["kpis"]> {
    const kpiRows = await this.db.execute(sql`
      SELECT COALESCE(SUM(t.total_fcfa), 0) AS gross,
             COALESCE(SUM(t.washer_commission_fcfa), 0) AS commissions,
             COUNT(*) FILTER (WHERE t.status = 'PAYE_ESPECES') AS paid_count,
             COUNT(*) FILTER (WHERE t.status = 'EN_ATTENTE') AS waiting_count,
             COUNT(*) FILTER (WHERE t.status = 'PRET_A_ENCAISSER') AS ready_count
        FROM wash_tickets t
       WHERE t.tenant_id = ${tenantId}
         AND t.created_at >= ${from.toISOString()}
         AND t.status <> 'ANNULE'
         ${stationFilter ? sql`AND t.station_id = ${stationFilter}` : sql``}
    `);
    const kpiRow = (kpiRows.rows[0] ?? {}) as Record<string, unknown>;
    const gross = toInt(kpiRow.gross);
    const commissions = toInt(kpiRow.commissions);
    const paidCount = toInt(kpiRow.paid_count);

    const ledgerRows = await this.db.execute(sql`
      SELECT COALESCE(SUM(l.amount_fcfa) FILTER (WHERE l.entry_type = 'PAYMENT_IN'), 0) AS cash_in,
             COALESCE(SUM(l.amount_fcfa) FILTER (WHERE l.entry_type = 'REFUND_OUT'), 0) AS refunds,
             COALESCE(SUM(l.amount_fcfa) FILTER (WHERE l.entry_type = 'EXPENSE_OUT'), 0) AS expenses
        FROM cash_ledger_entries l
       WHERE l.tenant_id = ${tenantId}
         AND l.created_at >= ${from.toISOString()}
         ${stationFilter ? sql`AND l.station_id = ${stationFilter}` : sql``}
    `);
    const ledgerRow = (ledgerRows.rows[0] ?? {}) as Record<string, unknown>;
    const cashIn = toInt(ledgerRow.cash_in);
    const refunds = toInt(ledgerRow.refunds);
    const expenses = toInt(ledgerRow.expenses);

    const bayRows = await this.db.execute(sql`
      SELECT COUNT(*) FILTER (WHERE b.status = 'OCCUPEE') AS active_bays,
             COUNT(*) AS total_bays
        FROM wash_bays b
       WHERE b.tenant_id = ${tenantId}
         ${stationFilter ? sql`AND b.station_id = ${stationFilter}` : sql``}
    `);
    const bayRow = (bayRows.rows[0] ?? {}) as Record<string, unknown>;

    let openDrawer: number | null = null;
    if (stationFilter) {
      const drawerRows = await this.db.execute(sql`
        SELECT COALESCE(SUM(CASE WHEN entry_type IN ('OPENING_FLOAT', 'PAYMENT_IN') THEN amount_fcfa ELSE -amount_fcfa END), 0) AS drawer
          FROM cash_ledger_entries
         WHERE tenant_id = ${tenantId} AND station_id = ${stationFilter}
      `);
      openDrawer = toInt(
        (drawerRows.rows[0] as Record<string, unknown> | undefined)?.drawer,
      );
    }

    return {
      generatedRevenueFCFA: gross,
      cashCollectedFCFA: cashIn,
      refundedFCFA: refunds,
      expensesFCFA: expenses,
      netCashResultFCFA: cashIn - refunds - expenses,
      washerCommissionsFCFA: commissions,
      estimatedMarginFCFA: gross - commissions - expenses,
      paidTicketsCount: paidCount,
      avgTicketFCFA: paidCount > 0 ? Math.floor(gross / paidCount) : 0,
      activeBaysCount: toInt(bayRow.active_bays),
      totalBaysCount: toInt(bayRow.total_bays),
      waitingQueueCount: toInt(kpiRow.waiting_count),
      readyToPayCount: toInt(kpiRow.ready_count),
      openDrawerTheoreticalFCFA: openDrawer,
    };
  }

  private async computeDailyRevenue(
    tenantId: string,
    stationFilter: string | null,
    from: Date,
  ): Promise<AnalyticsOverviewPayload["dailyRevenueSeries"]> {
    const rows = await this.db.execute(sql`
      SELECT to_char(d.day, 'YYYY-MM-DD') AS date_iso,
             COALESCE(SUM(t.total_fcfa), 0) AS gross,
             COUNT(t.id) AS wash_count
        FROM generate_series(${from.toISOString()}::date, CURRENT_DATE, '1 day') AS d(day)
        LEFT JOIN wash_tickets t
               ON t.tenant_id = ${tenantId}
              AND t.created_at >= d.day
              AND t.created_at < d.day + interval '1 day'
              AND t.status <> 'ANNULE'
              ${stationFilter ? sql`AND t.station_id = ${stationFilter}` : sql``}
       GROUP BY d.day
       ORDER BY d.day
    `);
    return rows.rows.map((row) => {
      const record = row as Record<string, unknown>;
      const dateISO = String(record.date_iso);
      return {
        dateISO,
        label: formatDayLabel(dateISO),
        grossRevenueFCFA: toInt(record.gross),
        washCount: toInt(record.wash_count),
        netRevenueFCFA: toInt(record.gross),
      };
    });
  }

  private async computeCategoryMix(
    tenantId: string,
    stationFilter: string | null,
    from: Date,
    totalRevenue: number,
  ): Promise<AnalyticsOverviewPayload["categoryMix"]> {
    const rows = await this.db.execute(sql`
      SELECT t.category, COUNT(*) AS count, COALESCE(SUM(t.total_fcfa), 0) AS revenue
        FROM wash_tickets t
       WHERE t.tenant_id = ${tenantId}
         AND t.created_at >= ${from.toISOString()}
         AND t.status <> 'ANNULE'
         ${stationFilter ? sql`AND t.station_id = ${stationFilter}` : sql``}
       GROUP BY t.category
       ORDER BY 3 DESC
    `);
    return rows.rows.map((row) => {
      const record = row as Record<string, unknown>;
      const revenue = toInt(record.revenue);
      return {
        category:
          record.category === null || record.category === undefined
            ? null
            : String(record.category),
        count: toInt(record.count),
        revenueFCFA: revenue,
        sharePercent: totalRevenue > 0 ? (revenue / totalRevenue) * 100 : 0,
      };
    });
  }

  private async computeWashers(
    tenantId: string,
    stationFilter: string | null,
    from: Date,
  ): Promise<AnalyticsOverviewPayload["washerLeaderboard"]> {
    const rows = await this.db.execute(sql`
      SELECT COALESCE(t.washer_id::text, '') AS washer_id,
             COALESCE(w.full_name, '—') AS full_name,
             COALESCE(st.name, '') AS station_name,
             COUNT(*) AS wash_count,
             COALESCE(SUM(t.total_fcfa), 0) AS revenue,
             COALESCE(SUM(t.washer_commission_fcfa), 0) AS commissions
        FROM wash_tickets t
        LEFT JOIN washers w ON w.id = t.washer_id
        LEFT JOIN stations st ON st.id = t.station_id AND t.washer_id IS NOT NULL
       WHERE t.tenant_id = ${tenantId}
         AND t.created_at >= ${from.toISOString()}
         AND t.status <> 'ANNULE'
         ${stationFilter ? sql`AND t.station_id = ${stationFilter}` : sql``}
       GROUP BY 1, 2, 3
      HAVING COUNT(*) > 0
       ORDER BY 5 DESC
       LIMIT 10
    `);
    return rows.rows.map((row) => {
      const record = row as Record<string, unknown>;
      return {
        washerId: String(record.washer_id ?? ""),
        fullName: String(record.full_name ?? "—"),
        stationName: String(record.station_name ?? ""),
        washCount: toInt(record.wash_count),
        generatedRevenueFCFA: toInt(record.revenue),
        commissionsFCFA: toInt(record.commissions),
      };
    });
  }

  private async computeStations(
    tenantId: string,
    stationFilter: string | null,
    from: Date,
  ): Promise<AnalyticsOverviewPayload["stationComparison"]> {
    const rows = await this.db.execute(sql`
      SELECT st.id::text AS station_id,
             st.name AS station_name,
             COALESCE(st.commune, '') AS commune,
             COUNT(t.id) FILTER (WHERE t.status <> 'ANNULE') AS wash_count,
             COALESCE(SUM(t.total_fcfa) FILTER (WHERE t.status <> 'ANNULE'), 0) AS cash_in,
             COUNT(b.id) AS total_bays,
             COUNT(b.id) FILTER (WHERE b.status = 'OCCUPEE') AS active_bays,
             EXISTS(SELECT 1 FROM cash_sessions cs WHERE cs.station_id = st.id AND cs.status = 'OUVERTE') AS cash_session_open
        FROM stations st
        LEFT JOIN wash_tickets t ON t.station_id = st.id AND t.tenant_id = ${tenantId} AND t.created_at >= ${from.toISOString()}
        LEFT JOIN wash_bays b ON b.station_id = st.id
       WHERE st.tenant_id = ${tenantId}
         ${stationFilter ? sql`AND st.id = ${stationFilter}` : sql``}
       GROUP BY st.id, st.name, st.commune
       ORDER BY st.name
    `);
    return rows.rows.map((row) => {
      const record = row as Record<string, unknown>;
      return {
        stationId: String(record.station_id),
        stationName: String(record.station_name),
        commune: String(record.commune ?? ""),
        washCount: toInt(record.wash_count),
        cashInFCFA: toInt(record.cash_in),
        totalBays: toInt(record.total_bays),
        activeBays: toInt(record.active_bays),
        cashSessionOpen: record.cash_session_open === true,
      };
    });
  }
}

export class AnalyticsScopeError extends Error {}

function toInt(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

function formatDayLabel(dateISO: string): string {
  const [, month, day] = dateISO.split("-");
  return month && day ? `${day}/${month}` : dateISO;
}
