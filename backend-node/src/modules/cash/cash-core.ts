import { createHash, randomUUID } from 'node:crypto';
import { sql, type SQL } from 'drizzle-orm';
import { CashError, toInt } from './cash-errors.js';
import type { CashCloseCommand, CashExpenseCommand, CashLedgerEntry, CashOpenCommand, CashPayoutsCommand, CashPaymentCommand, CashRefundCommand } from './cash-types.js';

interface TransactionClient {
  execute: (query: SQL) => Promise<{ rows: Record<string, unknown>[] }>;
}

export interface IdempotencyArgs {
  key?: string | undefined;
  tenantId: string;
  endpoint: string;
  requestHash: string;
  status: number;
}

interface IdempotencyRecord {
  request_hash: string;
  response_status: number;
  response_body: unknown;
}

export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, entry]) => entry !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`).join(',')}}`;
}

export function hashCashCommand(command: unknown): string {
  return createHash('sha256').update(stableStringify(command)).digest('hex');
}

function parseStoredBody(body: unknown): unknown {
  if (typeof body !== 'string') return body;
  try { return JSON.parse(body); } catch { return body; }
}

export async function runIdempotent<T>(
  tx: TransactionClient,
  args: IdempotencyArgs,
  work: () => Promise<T>,
): Promise<T> {
  if (!args.key) return work();

  const claim = await tx.execute(sql`
    INSERT INTO cash_idempotency_records (key, tenant_id, endpoint, request_hash, response_status)
    VALUES (${args.key}, ${args.tenantId}, ${args.endpoint}, ${args.requestHash}, ${args.status})
    ON CONFLICT (key) DO NOTHING
    RETURNING key
  `);
  if (claim.rows.length === 0) {
    const existing = await tx.execute(sql`
      SELECT request_hash, response_status, response_body
        FROM cash_idempotency_records
       WHERE key = ${args.key}
         AND tenant_id = ${args.tenantId}
         AND endpoint = ${args.endpoint}
    `);
    const row = existing.rows[0] as IdempotencyRecord | undefined;
    if (!row || row.request_hash !== args.requestHash) {
      throw new CashError(409, 'IDEMPOTENCY_CONFLICT', 'Clé d’idempotence déjà utilisée pour une autre requête');
    }
    if (Number(row.response_status) === 0) {
      throw new CashError(409, 'IDEMPOTENCY_IN_PROGRESS', 'Requête en cours de traitement');
    }
    return parseStoredBody(row.response_body) as T;
  }

  const response = await work();
  await tx.execute(sql`
    UPDATE cash_idempotency_records
       SET response_status = ${args.status},
           response_body = ${JSON.stringify(response)}::jsonb
     WHERE key = ${args.key}
       AND tenant_id = ${args.tenantId}
       AND endpoint = ${args.endpoint}
  `);
  return response;
}

export interface SessionAggregates {
  openingFloatFCFA: number;
  totalCashInFCFA: number;
  totalCashOutFCFA: number;
  totalRefundsFCFA: number;
  expectedCashFCFA: number;
}

export async function computeSessionAggregates(
  tx: TransactionClient,
  sessionId: string,
): Promise<SessionAggregates> {
  const result = await tx.execute(sql`
    SELECT
      COALESCE(SUM(amount_fcfa) FILTER (WHERE entry_type = 'OPENING_FLOAT'), 0) AS opening,
      COALESCE(SUM(amount_fcfa) FILTER (
        WHERE entry_type = 'PAYMENT_IN'
           OR (entry_type = 'COMPENSATION_ADJUSTMENT' AND direction = 'IN')
      ), 0) AS cash_in,
      COALESCE(SUM(amount_fcfa) FILTER (
        WHERE entry_type = 'EXPENSE_OUT'
           OR (entry_type = 'COMPENSATION_ADJUSTMENT' AND direction = 'OUT')
      ), 0) AS cash_out,
      COALESCE(SUM(amount_fcfa) FILTER (WHERE entry_type = 'REFUND_OUT'), 0) AS refunds
      FROM cash_ledger_entries
     WHERE session_id = ${sessionId}
  `);
  const row = (result.rows[0] ?? {}) as Record<string, unknown>;
  const opening = toInt(row.opening);
  const cashIn = toInt(row.cash_in);
  const cashOut = toInt(row.cash_out);
  const refunds = toInt(row.refunds);
  return {
    openingFloatFCFA: opening,
    totalCashInFCFA: cashIn,
    totalCashOutFCFA: cashOut,
    totalRefundsFCFA: refunds,
    expectedCashFCFA: opening + cashIn - cashOut - refunds,
  };
}

export async function applySessionAggregates(
  tx: TransactionClient,
  sessionId: string,
  aggregates: SessionAggregates,
): Promise<void> {
  await tx.execute(sql`
    UPDATE cash_sessions
       SET total_cash_in_fcfa = ${aggregates.totalCashInFCFA},
           total_cash_out_fcfa = ${aggregates.totalCashOutFCFA},
           total_refunds_fcfa = ${aggregates.totalRefundsFCFA},
           expected_cash_fcfa = ${aggregates.expectedCashFCFA}
     WHERE id = ${sessionId}
  `);
}

export interface LedgerEntryInput {
  id?: string;
  tenantId: string;
  stationId: string;
  sessionId: string;
  ticketId?: string | undefined;
  expenseCategory?: string | undefined;
  washerId?: string | undefined;
  entryType: CashLedgerEntry['entryType'];
  direction: 'IN' | 'OUT';
  amountFCFA: number;
  cashReceivedFCFA?: number | undefined;
  changeReturnedFCFA?: number | undefined;
  reason: string;
  parentEntryId?: string | undefined;
  idempotencyKey: string;
  operatorName: string;
}

export async function insertLedgerEntry(
  tx: TransactionClient,
  entry: LedgerEntryInput,
): Promise<string> {
  const id = entry.id ?? randomUUID();
  await tx.execute(sql`
    INSERT INTO cash_ledger_entries (
      id, tenant_id, station_id, session_id, ticket_id, entry_type, direction,
      amount_fcfa, cash_received_fcfa, change_returned_fcfa, expense_category,
      washer_id, reason, parent_entry_id, idempotency_key, operator_name
    ) VALUES (
      ${id}, ${entry.tenantId}, ${entry.stationId}, ${entry.sessionId},
      ${entry.ticketId ?? null}, ${entry.entryType}, ${entry.direction},
      ${entry.amountFCFA}, ${entry.cashReceivedFCFA ?? 0}, ${entry.changeReturnedFCFA ?? 0},
      ${entry.expenseCategory ?? null}, ${entry.washerId ?? null}, ${entry.reason},
      ${entry.parentEntryId ?? null}, ${entry.idempotencyKey}, ${entry.operatorName}
    )
  `);
  return id;
}

export function openCommandHash(command: CashOpenCommand): string {
  const { idempotencyKey, ...rest } = command;
  return hashCashCommand(rest);
}

export function paymentCommandHash(command: CashPaymentCommand): string {
  const { idempotencyKey, ...rest } = command;
  return hashCashCommand(rest);
}

export function refundCommandHash(command: CashRefundCommand): string {
  const { idempotencyKey, ...rest } = command;
  return hashCashCommand(rest);
}

export function expenseCommandHash(command: CashExpenseCommand): string {
  const { idempotencyKey, ...rest } = command;
  return hashCashCommand(rest);
}

export function payoutsCommandHash(command: CashPayoutsCommand): string {
  const { idempotencyKey, ...rest } = command;
  return hashCashCommand(rest);
}

export function closeCommandHash(command: CashCloseCommand): string {
  const { idempotencyKey, ...rest } = command;
  return hashCashCommand(rest);
}

export function newLedgerKey(base: string, suffix: string): string {
  return `${base}:${suffix}`;
}

export type Tx = TransactionClient;