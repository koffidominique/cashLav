import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '../../config/database.js';
import { ensureCashSchema } from './cash-schema.js';
import { CashError } from './cash-errors.js';
import {
  applySessionAggregates,
  computeSessionAggregates,
  insertLedgerEntry,
  newLedgerKey,
  openCommandHash,
  runIdempotent,
} from './cash-core.js';
import type { CashOpenCommand, CashOpenResult } from './cash-types.js';

const OPEN_ENDPOINT = 'cash.open';

export function findOpenSessionQuery(tenantId: string, stationId: string) {
  return sql`SELECT id FROM cash_sessions
    WHERE tenant_id = ${tenantId} AND station_id = ${stationId}
      AND UPPER(status) NOT IN ('CLOTUREE', 'CLOSED', 'FERMEE', 'FERMÉE') LIMIT 1`;
}

export class CashOpenService {
  constructor(private readonly db: Database) {}

  async open(command: CashOpenCommand): Promise<CashOpenResult> {
    await ensureCashSchema(this.db);
    const requestHash = openCommandHash(command);
    return this.db.transaction(async (tx) => {
      return runIdempotent(
        tx,
        {
          key: command.idempotencyKey,
          tenantId: command.tenantId,
          endpoint: OPEN_ENDPOINT,
          requestHash,
          status: 200,
        },
        async () => {
          const existing = await tx.execute(findOpenSessionQuery(command.tenantId, command.stationId));
          if (existing.rows.length > 0) {
            throw new CashError(
              409,
              'CASH_SESSION_ALREADY_OPEN',
              'Une session de caisse est déjà ouverte pour cette station',
            );
          }

          const sessionId = randomUUID();
          const inserted = await tx.execute(sql`
            INSERT INTO cash_sessions (
              id, tenant_id, station_id, opening_float_fcfa,
              total_cash_in_fcfa, total_cash_out_fcfa, total_refunds_fcfa,
              expected_cash_fcfa, status, opened_by
            ) VALUES (
              ${sessionId}, ${command.tenantId}, ${command.stationId}, ${command.openingFloatFCFA},
              0, 0, 0, ${command.openingFloatFCFA}, 'OUVERTE', ${command.operatorName}
            )
            RETURNING id, opened_at
          `);
          const session = inserted.rows[0] as Record<string, unknown> | undefined;
          if (!session) {
            throw new CashError(500, 'CASH_SESSION_OPEN_FAILED', "Impossible d'ouvrir la session de caisse");
          }

          await insertLedgerEntry(tx, {
            tenantId: command.tenantId,
            stationId: command.stationId,
            sessionId,
            entryType: 'OPENING_FLOAT',
            direction: 'IN',
            amountFCFA: command.openingFloatFCFA,
            reason: 'Fond de caisse initial',
            idempotencyKey: command.idempotencyKey
              ? newLedgerKey(command.idempotencyKey, 'open')
              : randomUUID(),
            operatorName: command.operatorName,
          });

          const aggregates = await computeSessionAggregates(tx, sessionId);
          await applySessionAggregates(tx, sessionId, aggregates);

          return {
            ok: true,
            sessionId,
            openingFloatFCFA: command.openingFloatFCFA,
            status: 'OUVERTE',
            openedAt: new Date(session.opened_at as string | Date).toISOString(),
          };
        },
      );
    });
  }
}