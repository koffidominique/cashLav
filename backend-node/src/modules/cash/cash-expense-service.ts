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
  expenseCommandHash,
} from './cash-core.js';
import type { CashExpenseCommand, CashExpenseResult } from './cash-types.js';

const EXPENSE_CATEGORIES = new Set<string>([
  'PRODUITS',
  'CARBURANT_GROUPE',
  'EAU_SODECI',
  'AVANCE_LAVEUR',
  'DIVERS',
]);

const WRITE_ENDPOINT = 'cash.write';

export class CashExpenseService {
  constructor(private readonly db: Database) {}

  async expense(command: CashExpenseCommand): Promise<CashExpenseResult> {
    await ensureCashSchema(this.db);
    if (!EXPENSE_CATEGORIES.has(command.category)) {
      throw new CashError(400, 'INVALID_EXPENSE_CATEGORY', 'Catégorie de dépense invalide');
    }
    const requestHash = expenseCommandHash(command);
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

          if (command.washerId) {
            const washer = await tx.execute(sql`
              SELECT id FROM washers
               WHERE id = ${command.washerId}
                 AND tenant_id = ${command.tenantId}
                 AND station_id = ${command.stationId}
               LIMIT 1
            `);
            if (washer.rows.length === 0) {
              throw new CashError(404, 'WASHER_NOT_FOUND', 'Laveur introuvable pour cette station');
            }
          }

          const expenseId = await insertLedgerEntry(tx, {
            tenantId: command.tenantId,
            stationId: command.stationId,
            sessionId: String(sessionRow.id),
            entryType: 'EXPENSE_OUT',
            direction: 'OUT',
            amountFCFA: command.amountFCFA,
            expenseCategory: command.category,
            washerId: command.washerId,
            reason: command.description,
            idempotencyKey: command.idempotencyKey
              ? newLedgerKey(command.idempotencyKey, 'expense')
              : randomUUID(),
            operatorName: command.operatorName,
          });

          await tx.execute(sql`
            INSERT INTO cash_expenses (
              id, tenant_id, station_id, session_id, category, description, amount_fcfa
            ) VALUES (
              ${expenseId}, ${command.tenantId}, ${command.stationId}, ${sessionRow.id},
              ${command.category}, ${command.description}, ${command.amountFCFA}
            )
          `);

          const aggregates = await computeSessionAggregates(tx, String(sessionRow.id));
          await applySessionAggregates(tx, String(sessionRow.id), aggregates);

          return {
            ok: true,
            expenseId,
            amountFCFA: command.amountFCFA,
            sessionId: String(sessionRow.id),
          };
        },
      );
    });
  }
}