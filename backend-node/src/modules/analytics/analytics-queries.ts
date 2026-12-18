import { sql } from "drizzle-orm";
import type { Database as DrizzleDatabase } from "../../config/database.js";
import { formatDayLabel, toInt, type AnalyticsOverviewPayload } from "./analytics-types.js";

export async function queryDailyRevenue(
  db: DrizzleDatabase,
  tenantId: string,
  stationFilter: readonly string[],
  from: Date,
): Promise<AnalyticsOverviewPayload["dailyRevenueSeries"]> {
  const rows = await db.execute(sql`
    SELECT to_char(d.day, 'YYYY-MM-DD') AS date_iso,
           COALESCE(SUM(t.total_fcfa), 0) AS gross,
           COUNT(t.id) AS wash_count
      FROM generate_series(${from.toISOString()}::date, CURRENT_DATE, '1 day') AS d(day)
      LEFT JOIN wash_tickets t
             ON t.tenant_id = ${tenantId}
            AND t.created_at >= d.day
            AND t.created_at < d.day + interval '1 day'
            AND t.status NOT IN ('ANNULE', 'CANCELLED')
            ${stationFilter.length ? sql`AND t.station_id IN (${sql.join(stationFilter.map(id => sql`${id}`), sql`, `)})` : sql`AND FALSE`}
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

export async function queryCategoryMix(
  db: DrizzleDatabase,
  tenantId: string,
  stationFilter: readonly string[],
  from: Date,
  totalRevenue: number,
): Promise<AnalyticsOverviewPayload["categoryMix"]> {
  const rows = await db.execute(sql`
    SELECT t.category, COUNT(*) AS count, COALESCE(SUM(t.total_fcfa), 0) AS revenue
      FROM wash_tickets t
     WHERE t.tenant_id = ${tenantId}
       AND t.created_at >= ${from.toISOString()}
       AND t.status NOT IN ('ANNULE', 'CANCELLED')
       ${stationFilter.length ? sql`AND t.station_id IN (${sql.join(stationFilter.map(id => sql`${id}`), sql`, `)})` : sql`AND FALSE`}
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

export async function queryWasherLeaderboard(
  db: DrizzleDatabase,
  tenantId: string,
  stationFilter: readonly string[],
  from: Date,
): Promise<AnalyticsOverviewPayload["washerLeaderboard"]> {
  const rows = await db.execute(sql`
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
       AND t.status NOT IN ('ANNULE', 'CANCELLED')
       ${stationFilter.length ? sql`AND t.station_id IN (${sql.join(stationFilter.map(id => sql`${id}`), sql`, `)})` : sql`AND FALSE`}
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

export async function queryStationComparison(
  db: DrizzleDatabase,
  tenantId: string,
  stationFilter: readonly string[],
  from: Date,
): Promise<AnalyticsOverviewPayload["stationComparison"]> {
  const rows = await db.execute(sql`
    SELECT st.id::text AS station_id,
           st.name AS station_name,
           COALESCE(st.address, '') AS commune,
           COUNT(DISTINCT t.id) FILTER (WHERE t.status NOT IN ('ANNULE', 'CANCELLED')) AS wash_count,
           COALESCE(SUM(t.total_fcfa) FILTER (WHERE t.status NOT IN ('ANNULE', 'CANCELLED')), 0) AS cash_in,
           (SELECT COUNT(*) FROM wash_bays b WHERE b.station_id = st.id AND b.tenant_id = st.tenant_id) AS total_bays,
           (SELECT COUNT(*) FROM wash_bays b WHERE b.station_id = st.id AND b.tenant_id = st.tenant_id AND LOWER(b.status) IN ('occupee', 'occupied')) AS active_bays,
           EXISTS(SELECT 1 FROM cash_sessions cs WHERE cs.station_id = st.id AND LOWER(cs.status) IN ('ouverte', 'open')) AS cash_session_open
      FROM stations st
      LEFT JOIN wash_tickets t ON t.station_id = st.id AND t.tenant_id = ${tenantId} AND t.created_at >= ${from.toISOString()}
     WHERE st.tenant_id = ${tenantId}
       ${stationFilter.length ? sql`AND st.id IN (${sql.join(stationFilter.map(id => sql`${id}`), sql`, `)})` : sql`AND FALSE`}
     GROUP BY st.id, st.name, st.address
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
