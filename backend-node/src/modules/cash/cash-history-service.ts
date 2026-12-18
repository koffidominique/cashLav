import { sql, type SQL } from 'drizzle-orm';
import type { Database } from '../../config/database.js';
import { ensureCashSchema } from './cash-schema.js';
import { CashError } from './cash-errors.js';
import { mapCashSessionRow, mapLedgerRow } from './cash-errors.js';
import type {
  CashClosureHistoryItem,
  CashClosuresHistoryResponse,
  CashHistoryQuery,
  CashLedgerEntry,
  CashSession,
} from './cash-types.js';

const EMPTY_TOTALS = {
  sessionsCount: 0,
  closedCount: 0,
  openingFloatFCFA: 0,
  totalCashInFCFA: 0,
  totalCashOutFCFA: 0,
  totalRefundsFCFA: 0,
  expectedCashFCFA: 0,
  countedCashFCFA: 0,
  varianceFCFA: 0,
};

export class CashHistoryService {
  constructor(private readonly db: Database) {}

  async history(query: CashHistoryQuery): Promise<CashClosuresHistoryResponse> {
    await ensureCashSchema(this.db);

    const dateFrom = query.dateFrom ?? '1970-01-01';
    const dateTo = query.dateTo ?? '9999-12-31';
    const conditions: SQL[] = [
      sql`tenant_id = ${query.tenantId}`,
      sql`COALESCE(closed_at, opened_at)::date BETWEEN ${dateFrom}::date AND ${dateTo}::date`,
    ];

    if (query.stationId === 'ALL') {
      if (query.role === 'CASHIER') {
        throw new CashError(403, 'CROSS_STATION_DENIED', 'La caissier ne peut pas consulter l’ensemble des stations');
      }
      if (query.role === 'MANAGER' || (query.role === 'OWNER' && query.stationIds.length > 0)) {
        if (query.stationIds.length === 0) {
          throw new CashError(403, 'CROSS_STATION_DENIED', 'Aucune station autorisée');
        }
        const stationList = sql.join(query.stationIds.map((id) => sql`${id}`), sql`,`);
        conditions.push(sql`station_id IN (${stationList})`);
      }
    } else {
      if (query.role !== 'SUPERADMIN' && !query.stationIds.includes(query.stationId)) {
        throw new CashError(403, 'STATION_MISMATCH', 'Cette station n’est pas autorisée pour votre compte');
      }
      conditions.push(sql`station_id = ${query.stationId}`);
    }

    const status = query.status ?? 'ALL';
    if (status === 'CLOTUREE') {
      conditions.push(sql`UPPER(status) IN ('CLOTUREE', 'CLOSED', 'FERMEE', 'FERMÉE')`);
    } else if (status === 'OUVERTE') {
      conditions.push(sql`UPPER(status) NOT IN ('CLOTUREE', 'CLOSED', 'FERMEE', 'FERMÉE')`);
    }
    if (query.onlyVariance) {
      conditions.push(sql`variance_fcfa IS NOT NULL AND variance_fcfa <> 0`);
    }

    const sessionResult = await this.db.execute(sql`
      SELECT * FROM cash_sessions
       WHERE ${sql.join(conditions, sql` AND `)}
       ORDER BY COALESCE(closed_at, opened_at) DESC
       LIMIT 500
    `);
    const sessions = (sessionResult.rows as Record<string, unknown>[]).map(mapCashSessionRow);
    if (sessions.length === 0) {
      return {
        scope: query.stationId === 'ALL' ? 'ALL' : 'station',
        dateFrom,
        dateTo,
        totals: { ...EMPTY_TOTALS },
        items: [],
      };
    }

    const stationIds = [...new Set(sessions.map((session) => session.stationId))];
    const sessionIds = sessions.map((session) => session.id);
    const stationList = sql.join(stationIds.map((id) => sql`${id}`), sql`,`);
    const stationResult = await this.db.execute(sql`
      SELECT id, name, address FROM stations
       WHERE id IN (${stationList})
    `);
    const entryList = sql.join(sessionIds.map((id) => sql`${id}`), sql`,`);
    const entryResult = await this.db.execute(sql`
      SELECT * FROM cash_ledger_entries
       WHERE session_id IN (${entryList})
       ORDER BY created_at ASC, id ASC
    `);

    const stations = new Map(
      (stationResult.rows as Record<string, unknown>[]).map((row) => [String(row.id), row]),
    );
    const entriesBySession = new Map<string, CashLedgerEntry[]>();
    for (const row of entryResult.rows as Record<string, unknown>[]) {
      const entry = mapLedgerRow(row);
      const entries = entriesBySession.get(entry.sessionId) ?? [];
      entries.push(entry);
      entriesBySession.set(entry.sessionId, entries);
    }

    const items: CashClosureHistoryItem[] = sessions.map((session: CashSession) => {
      const station = stations.get(session.stationId);
      const entries = entriesBySession.get(session.id) ?? [];
      return {
        session,
        stationName: station ? String(station.name) : 'Station inconnue',
        stationCode: station ? String(station.id) : session.stationId,
        commune: station?.address ? String(station.address) : '',
        paidTicketsCount: entries.filter((entry) => entry.entryType === 'PAYMENT_IN').length,
        entriesCount: entries.length,
        entries,
      };
    });

    const totals = { ...EMPTY_TOTALS };
    for (const item of items) {
      const session = item.session;
      const counted = session.countedCashFCFA ?? session.expectedCashFCFA;
      totals.sessionsCount += 1;
      if (session.closedAt) totals.closedCount += 1;
      totals.openingFloatFCFA += session.openingFloatFCFA;
      totals.totalCashInFCFA += session.totalCashInFCFA;
      totals.totalCashOutFCFA += session.totalCashOutFCFA;
      totals.totalRefundsFCFA += session.totalRefundsFCFA;
      totals.expectedCashFCFA += session.expectedCashFCFA;
      totals.countedCashFCFA += counted;
      totals.varianceFCFA += counted - session.expectedCashFCFA;
    }

    return {
      scope: query.stationId === 'ALL' ? 'ALL' : 'station',
      dateFrom,
      dateTo,
      totals,
      items,
    };
  }
}