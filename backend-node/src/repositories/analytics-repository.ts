import { sql } from 'drizzle-orm';
import type { Database } from '../config/database.js';

export interface AnalyticsKpis {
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
}

/**
 * KPI queries for the analytics overview, scoped by tenant and optionally by
 * station. Amounts stay strict FCFA integers; the repository only reads
 * pre-existing transactional tables (no ledger table is assumed).
 */
export class AnalyticsRepository {
  constructor(private readonly db: Database) {}

  async collectKpis(
    tenantId: string,
    stationFilter: readonly string[],
    from: Date,
  ): Promise<AnalyticsKpis> {
    const ticketScope = stationFilter.length ? sql`AND t.station_id IN (${sql.join(stationFilter.map(id => sql`${id}`), sql`, `)})` : sql`AND FALSE`;
    const stationScope = stationFilter.length ? sql`AND cs.station_id IN (${sql.join(stationFilter.map(id => sql`${id}`), sql`, `)})` : sql`AND FALSE`;
    const expenseScope = stationFilter.length ? sql`AND e.station_id IN (${sql.join(stationFilter.map(id => sql`${id}`), sql`, `)})` : sql`AND FALSE`;
    const bayScope = stationFilter.length ? sql`AND b.station_id IN (${sql.join(stationFilter.map(id => sql`${id}`), sql`, `)})` : sql`AND FALSE`;

    const ticketRows = await this.db.execute(sql`
      SELECT COALESCE(SUM(t.total_fcfa), 0) AS gross,
             COALESCE(SUM(t.washer_commission_fcfa), 0) AS commissions,
             COUNT(*) FILTER (WHERE t.status IN ('PAYE_ESPECES', 'PAYEE', 'PAIE')) AS paid_count,
             COUNT(*) FILTER (WHERE t.status = 'EN_ATTENTE') AS waiting_count,
             COUNT(*) FILTER (WHERE t.status = 'PRET_A_ENCAISSER') AS ready_count
        FROM wash_tickets t
       WHERE t.tenant_id = ${tenantId}
         AND t.created_at >= ${from.toISOString()}
         AND t.status NOT IN ('ANNULE', 'CANCELLED')
         ${ticketScope}
    `);
    const ticketRow = (ticketRows.rows[0] ?? {}) as Record<string, unknown>;

    const sessionRows = await this.db.execute(sql`
      SELECT COALESCE(SUM(cs.total_cash_in_fcfa), 0) AS cash_in,
             COALESCE(SUM(cs.total_cash_out_fcfa), 0) AS cash_out
        FROM cash_sessions cs
       WHERE cs.tenant_id = ${tenantId}
         AND cs.opened_at >= ${from.toISOString()}
         ${stationScope}
    `);
    const sessionRow = (sessionRows.rows[0] ?? {}) as Record<string, unknown>;

    const expenseRows = await this.db.execute(sql`
      SELECT COALESCE(SUM(e.amount_fcfa), 0) AS expenses
        FROM cash_expenses e
       WHERE e.tenant_id = ${tenantId}
         AND e.created_at >= ${from.toISOString()}
         ${expenseScope}
    `);
    const expenseRow = (expenseRows.rows[0] ?? {}) as Record<string, unknown>;

    const bayRows = await this.db.execute(sql`
      SELECT COUNT(*) FILTER (WHERE LOWER(b.status) IN ('occupee', 'occupied')) AS active_bays,
             COUNT(*) AS total_bays
        FROM wash_bays b
       WHERE b.tenant_id = ${tenantId}
         ${bayScope}
    `);
    const bayRow = (bayRows.rows[0] ?? {}) as Record<string, unknown>;

    const drawerRows = await this.db.execute(sql`
      SELECT COALESCE(SUM(COALESCE(cs.opening_float_fcfa, 0) + COALESCE(cs.total_cash_in_fcfa, 0) - COALESCE(cs.total_cash_out_fcfa, 0)), 0) AS drawer
        FROM cash_sessions cs
       WHERE cs.tenant_id = ${tenantId}
         AND cs.status IN ('OUVERTE', 'OPEN', 'open')
         ${stationScope}
    `);
    const drawerRow = (drawerRows.rows[0] ?? {}) as Record<string, unknown>;

    const gross = toInt(ticketRow.gross);
    const commissions = toInt(ticketRow.commissions);
    const paidCount = toInt(ticketRow.paid_count);
    const cashIn = toInt(sessionRow.cash_in);
    const cashOut = toInt(sessionRow.cash_out);
    const expenses = toInt(expenseRow.expenses);

    return {
      generatedRevenueFCFA: gross,
      cashCollectedFCFA: cashIn,
      refundedFCFA: cashOut,
      expensesFCFA: expenses,
      netCashResultFCFA: cashIn - cashOut - expenses,
      washerCommissionsFCFA: commissions,
      estimatedMarginFCFA: gross - commissions - expenses,
      paidTicketsCount: paidCount,
      avgTicketFCFA: paidCount > 0 ? Math.floor(gross / paidCount) : 0,
      activeBaysCount: toInt(bayRow.active_bays),
      totalBaysCount: toInt(bayRow.total_bays),
      waitingQueueCount: toInt(ticketRow.waiting_count),
      readyToPayCount: toInt(ticketRow.ready_count),
      openDrawerTheoreticalFCFA: toInt(drawerRow.drawer),
    };
  }
}

function toInt(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}