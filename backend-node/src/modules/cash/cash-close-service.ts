import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '../../config/database.js';
import { ensureCashSchema } from './cash-schema.js';
import { CashError, normalizeDenominations } from './cash-errors.js';
import {
  computeSessionAggregates,
  insertLedgerEntry,
  newLedgerKey,
  closeCommandHash,
  runIdempotent,
} from './cash-core.js';
import type { CashCloseCommand, CashCloseResult } from './cash-types.js';

const CLOSE_ENDPOINT = 'cash.close';

export class CashCloseService {
  constructor(private readonly db: Database) {}

  async close(command: CashCloseCommand): Promise<CashCloseResult> {
    await ensureCashSchema(this.db);
    const requestHash = closeCommandHash(command);
    const denominations = normalizeDenominations(command.denominations);
    return this.db.transaction(async (tx) => {
      return runIdempotent(
        tx,
        {
          key: command.idempotencyKey,
          tenantId: command.tenantId,
          endpoint: CLOSE_ENDPOINT,
          requestHash,
          status: 200,
        },
        async () => {
          const session = await tx.execute(sql`
            SELECT * FROM cash_sessions
             WHERE tenant_id = ${command.tenantId}
               AND station_id = ${command.stationId}
               AND UPPER(status) NOT IN ('CLOTUREE', 'CLOSED', 'FERMEE', 'FERMÉE')
             ORDER BY opened_at DESC
             LIMIT 1
             FOR UPDATE
          `);
          const sessionRow = session.rows[0] as Record<string, unknown> | undefined;
          if (!sessionRow) {
            throw new CashError(409, 'CASH_SESSION_CLOSED', 'Aucune session de caisse ouverte pour cette station');
          }

          const before = await computeSessionAggregates(tx, String(sessionRow.id));
          const variance = command.countedCashFCFA - before.expectedCashFCFA;
          if (variance !== 0) {
            await insertLedgerEntry(tx, {
              tenantId: command.tenantId,
              stationId: command.stationId,
              sessionId: String(sessionRow.id),
              entryType: 'COMPENSATION_ADJUSTMENT',
              direction: variance > 0 ? 'IN' : 'OUT',
              amountFCFA: Math.abs(variance),
              reason: 'Écart de caisse à la clôture',
              idempotencyKey: command.idempotencyKey
                ? newLedgerKey(command.idempotencyKey, 'variance')
                : randomUUID(),
              operatorName: command.operatorName,
            });
          }

          const denominationsSql = denominations
            ? sql`${JSON.stringify(denominations)}::jsonb`
            : sql`NULL`;
          const updated = await tx.execute(sql`
            UPDATE cash_sessions
               SET total_cash_in_fcfa = ${before.totalCashInFCFA},
                   total_cash_out_fcfa = ${before.totalCashOutFCFA},
                   total_refunds_fcfa = ${before.totalRefundsFCFA},
                   expected_cash_fcfa = ${before.expectedCashFCFA},
                   counted_cash_fcfa = ${command.countedCashFCFA},
                   variance_fcfa = ${variance},
                   status = 'CLOTUREE',
                   closed_at = NOW(),
                   closed_by = ${command.operatorName},
                   denominations = ${denominationsSql}
             WHERE id = ${String(sessionRow.id)}
             RETURNING id, closed_at, total_cash_in_fcfa, total_cash_out_fcfa,
                       total_refunds_fcfa, expected_cash_fcfa, counted_cash_fcfa,
                       variance_fcfa
          `);
          const closed = updated.rows[0] as Record<string, unknown> | undefined;
          if (!closed) {
            throw new CashError(500, 'CASH_CLOSE_FAILED', "Impossible de clôturer la session de caisse");
          }

          return {
            ok: true,
            sessionId: String(closed.id),
            status: 'CLOTUREE',
            closedAt: new Date(closed.closed_at as string | Date).toISOString(),
            expectedCashFCFA: before.expectedCashFCFA,
            declaredCashFCFA: command.countedCashFCFA,
            varianceFCFA: variance,
            totalCashInFCFA: before.totalCashInFCFA,
            totalCashOutFCFA: before.totalCashOutFCFA,
            totalRefundsFCFA: before.totalRefundsFCFA,
            ...(denominations ? { denominations } : {}),
          };
        },
      );
    });
  }
}