import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '../../config/database.js';
import { ensureCashSchema } from './cash-schema.js';
import { CashError, toInt } from './cash-errors.js';
import {
  applySessionAggregates,
  computeSessionAggregates,
  insertLedgerEntry,
  newLedgerKey,
  runIdempotent,
  refundCommandHash,
} from './cash-core.js';
import type { CashRefundCommand, CashRefundResult } from './cash-types.js';

const WRITE_ENDPOINT = 'cash.write';

export class CashRefundService {
  constructor(private readonly db: Database) {}

  async refund(command: CashRefundCommand): Promise<CashRefundResult> {
    await ensureCashSchema(this.db);
    const requestHash = refundCommandHash(command);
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

          const parentResult = await tx.execute(sql`
            SELECT * FROM cash_ledger_entries
             WHERE id = ${command.parentEntryId}
               AND tenant_id = ${command.tenantId}
               AND station_id = ${command.stationId}
               AND session_id = ${sessionRow.id}
               AND entry_type = 'PAYMENT_IN'
             FOR UPDATE
          `);
          const parent = parentResult.rows[0] as Record<string, unknown> | undefined;
          if (!parent) {
            throw new CashError(404, 'REFUND_PARENT_NOT_FOUND', 'Paiement d’origine introuvable pour cette session');
          }

          const alreadyResult = await tx.execute(sql`
            SELECT COALESCE(SUM(amount_fcfa), 0) AS total
              FROM cash_ledger_entries
             WHERE parent_entry_id = ${command.parentEntryId}
               AND entry_type = 'REFUND_OUT'
          `);
          const alreadyRefunded = toInt((alreadyResult.rows[0] as Record<string, unknown> | undefined)?.total);
          const parentAmount = toInt(parent.amount_fcfa);
          if (alreadyRefunded + command.amountFCFA > parentAmount) {
            throw new CashError(
              409,
              'REFUND_EXCEEDS_PAID',
              'Le remboursement dépasse le montant net encaissé sur ce paiement',
            );
          }

          const ledgerId = await insertLedgerEntry(tx, {
            tenantId: command.tenantId,
            stationId: command.stationId,
            sessionId: String(sessionRow.id),
            entryType: 'REFUND_OUT',
            direction: 'OUT',
            amountFCFA: command.amountFCFA,
            reason: command.reason,
            parentEntryId: command.parentEntryId,
            idempotencyKey: command.idempotencyKey
              ? newLedgerKey(command.idempotencyKey, 'refund')
              : randomUUID(),
            operatorName: command.operatorName,
          });

          await tx.execute(sql`
            INSERT INTO cash_refunds (
              id, tenant_id, station_id, session_id, parent_entry_id, amount_fcfa, reason
            ) VALUES (
              ${ledgerId}, ${command.tenantId}, ${command.stationId}, ${sessionRow.id},
              ${command.parentEntryId}, ${command.amountFCFA}, ${command.reason}
            )
          `);

          const aggregates = await computeSessionAggregates(tx, String(sessionRow.id));
          await applySessionAggregates(tx, String(sessionRow.id), aggregates);

          return {
            ok: true,
            refundId: ledgerId,
            amountFCFA: command.amountFCFA,
            sessionId: String(sessionRow.id),
          };
        },
      );
    });
  }
}