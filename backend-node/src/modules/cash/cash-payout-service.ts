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
  runIdempotent,
  payoutsCommandHash,
} from './cash-core.js';
import type { CashPayoutsCommand, CashPayoutsResult } from './cash-types.js';

const WRITE_ENDPOINT = 'cash.write';

export class CashPayoutService {
  constructor(private readonly db: Database) {}

  async payouts(command: CashPayoutsCommand): Promise<CashPayoutsResult> {
    await ensureCashSchema(this.db);
    const requestHash = payoutsCommandHash(command);
    const batchKey = command.idempotencyKey ?? randomUUID();
    return this.db.transaction(async (tx) => {
      return runIdempotent(
        tx,
        {
          key: command.idempotencyKey,
          tenantId: command.tenantId,
          endpoint: WRITE_ENDPOINT,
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

          let totalPayouts = 0;
          for (const payout of command.payouts) {
            const payoutTotal = payout.commissionSettledFCFA + payout.tipFromDrawerFCFA;
            if (payoutTotal <= 0) {
              throw new CashError(400, 'INVALID_PAYOUT', 'Chaque versement doit être strictement positif');
            }
            totalPayouts += payoutTotal;
            const washer = await tx.execute(sql`
              SELECT id FROM washers
               WHERE id = ${payout.washerId}
                 AND tenant_id = ${command.tenantId}
                 AND station_id = ${command.stationId}
               LIMIT 1
            `);
            if (washer.rows.length === 0) {
              throw new CashError(404, 'WASHER_NOT_FOUND', 'Laveur introuvable pour cette station');
            }
          }

          const before = await computeSessionAggregates(tx, String(sessionRow.id));
          if (before.expectedCashFCFA < totalPayouts) {
            throw new CashError(409, 'INSUFFICIENT_CASH', 'La caisse ne dispose pas des fonds nécessaires');
          }

          const payoutIds: string[] = [];
          for (const [index, payout] of command.payouts.entries()) {
            const payoutId = randomUUID();
            const ledgerKey = newLedgerKey(batchKey, `payout:${index}`);
            const ledgerId = await insertLedgerEntry(tx, {
              tenantId: command.tenantId,
              stationId: command.stationId,
              sessionId: String(sessionRow.id),
              washerId: payout.washerId,
              entryType: 'COMPENSATION_ADJUSTMENT',
              direction: 'OUT',
              amountFCFA: payout.commissionSettledFCFA + payout.tipFromDrawerFCFA,
              reason: payout.label
                ? `Versement laveur : ${payout.label}`
                : 'Versement laveur (commission et pourboire)',
              idempotencyKey: ledgerKey,
              operatorName: command.operatorName,
            });
            await tx.execute(sql`
              INSERT INTO washer_payouts (
                id, tenant_id, station_id, session_id, washer_id,
                commission_settled_fcfa, tip_from_drawer_fcfa, note,
                ledger_entry_id, idempotency_key
              ) VALUES (
                ${payoutId}, ${command.tenantId}, ${command.stationId}, ${sessionRow.id},
                ${payout.washerId}, ${payout.commissionSettledFCFA}, ${payout.tipFromDrawerFCFA},
                ${command.note ?? null}, ${ledgerId}, ${ledgerKey}
              )
            `);
            payoutIds.push(payoutId);
          }

          const aggregates = await computeSessionAggregates(tx, String(sessionRow.id));
          await applySessionAggregates(tx, String(sessionRow.id), aggregates);

          return {
            ok: true,
            totalPayoutsFCFA: totalPayouts,
            sessionId: String(sessionRow.id),
            payoutIds,
          };
        },
      );
    });
  }
}