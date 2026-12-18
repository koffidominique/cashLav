import type { CashDenominationCount, CashLedgerEntry, CashSession, ExpenseCategory } from './cash-types.js';

export class CashError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'CashError';
  }
}

export function toInt(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

export function isPaidStatus(status: string): boolean {
  const normalized = status.trim().toUpperCase();
  return (
    normalized === 'PAYE_ESPECES' ||
    normalized === 'PAYE' ||
    normalized === 'PAYEE' ||
    normalized === 'PAIE'
  );
}

export function isClosedStatus(status: string): boolean {
  const normalized = status.trim().toUpperCase();
  return (
    normalized === 'CLOTUREE' ||
    normalized === 'CLOSED' ||
    normalized === 'FERMEE' ||
    normalized === 'FERMÉE'
  );
}

export function normalizeSessionStatus(status: string): 'OUVERTE' | 'CLOTUREE' {
  return isClosedStatus(status) ? 'CLOTUREE' : 'OUVERTE';
}

export function normalizeDenominations(value: unknown): CashDenominationCount | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const source = value as Record<string, unknown>;
  const denominations: CashDenominationCount = {
    b10000: toInt(source.b10000),
    b5000: toInt(source.b5000),
    b2000: toInt(source.b2000),
    b1000: toInt(source.b1000),
    b500: toInt(source.b500),
    coins: toInt(source.coins),
  };
  return denominations;
}

export function sumDenominations(value: CashDenominationCount | undefined): number {
  if (!value) return 0;
  return (
    value.b10000 +
    value.b5000 +
    value.b2000 +
    value.b1000 +
    value.b500 +
    value.coins
  );
}

export function mapLedgerRow(row: Record<string, unknown>): CashLedgerEntry {
  const entry: CashLedgerEntry = {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    stationId: String(row.station_id),
    sessionId: String(row.session_id),
    entryType: row.entry_type as CashLedgerEntry['entryType'],
    direction: row.direction as 'IN' | 'OUT',
    amountFCFA: toInt(row.amount_fcfa),
    cashReceivedFCFA: toInt(row.cash_received_fcfa),
    changeReturnedFCFA: toInt(row.change_returned_fcfa),
    reason: String(row.reason ?? ''),
    idempotencyKey: String(row.idempotency_key),
    operatorName: String(row.operator_name ?? 'system'),
    createdAt: new Date(row.created_at as string | Date).toISOString(),
  };
  if (row.ticket_id) entry.ticketId = String(row.ticket_id);
  if (row.expense_category) entry.expenseCategory = row.expense_category as ExpenseCategory;
  if (row.washer_id) entry.washerId = String(row.washer_id);
  if (row.parent_entry_id) entry.parentEntryId = String(row.parent_entry_id);
  return entry;
}

export function mapCashSessionRow(row: Record<string, unknown>): CashSession {
  const session: CashSession = {
    id: String(row.id),
    tenantId: String(row.tenant_id),
    stationId: String(row.station_id),
    openedAt: new Date(row.opened_at as string | Date).toISOString(),
    openingFloatFCFA: toInt(row.opening_float_fcfa),
    totalCashInFCFA: toInt(row.total_cash_in_fcfa),
    totalCashOutFCFA: toInt(row.total_cash_out_fcfa),
    totalRefundsFCFA: toInt(row.total_refunds_fcfa),
    expectedCashFCFA: toInt(row.expected_cash_fcfa),
    openedBy: String(row.opened_by ?? 'system'),
    status: normalizeSessionStatus(String(row.status)),
  };
  if (row.closed_at) session.closedAt = new Date(row.closed_at as string | Date).toISOString();
  if (row.counted_cash_fcfa !== null && row.counted_cash_fcfa !== undefined) {
    session.countedCashFCFA = toInt(row.counted_cash_fcfa);
  }
  if (row.variance_fcfa !== null && row.variance_fcfa !== undefined) {
    session.varianceFCFA = toInt(row.variance_fcfa);
  }
  if (row.closed_by) session.closedBy = String(row.closed_by);
  const denominations = normalizeDenominations(row.denominations);
  if (denominations) session.denominations = denominations;
  return session;
}

export function cashSessionTotals(session: CashSession): {
  expectedCashFCFA: number;
  countedCashFCFA: number;
  varianceFCFA: number;
} {
  const counted = session.countedCashFCFA ?? session.expectedCashFCFA;
  return {
    expectedCashFCFA: session.expectedCashFCFA,
    countedCashFCFA: counted,
    varianceFCFA: counted - session.expectedCashFCFA,
  };
}