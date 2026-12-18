import type { ExpenseCategory } from './core.ts';

export type LedgerEntryType =
  | 'OPENING_FLOAT'
  | 'PAYMENT_IN'
  | 'EXPENSE_OUT'
  | 'REFUND_OUT'
  | 'COMPENSATION_ADJUSTMENT';

export interface CashLedgerEntry {
  id: string;
  tenantId: string;
  stationId: string;
  sessionId: string;
  ticketId?: string;
  expenseCategory?: ExpenseCategory;
  washerId?: string;
  entryType: LedgerEntryType;
  direction: 'IN' | 'OUT';
  amountFCFA: number; // strictly positive integer XOF
  cashReceivedFCFA: number;
  changeReturnedFCFA: number;
  reason: string;
  parentEntryId?: string;
  idempotencyKey: string;
  operatorName: string;
  createdAt: string;
}

export interface CashDenominationCount {
  b10000: number;
  b5000: number;
  b2000: number;
  b1000: number;
  b500: number;
  coins: number;
}

export interface CashSession {
  id: string;
  tenantId: string;
  stationId: string;
  openedAt: string;
  closedAt?: string;
  openingFloatFCFA: number;
  totalCashInFCFA: number;
  totalCashOutFCFA: number;
  totalRefundsFCFA: number;
  expectedCashFCFA: number;
  countedCashFCFA?: number;
  denominations?: CashDenominationCount;
  varianceFCFA?: number;
  openedBy: string;
  closedBy?: string;
  status: 'OUVERTE' | 'CLOTUREE';
}

export interface CashClosureHistoryItem {
  session: CashSession;
  stationName: string;
  stationCode: string;
  commune: string;
  paidTicketsCount: number;
  entriesCount: number;
  entries: CashLedgerEntry[];
}

export interface CashClosuresHistoryResponse {
  scope: 'station' | 'ALL';
  dateFrom: string;
  dateTo: string;
  totals: {
    sessionsCount: number;
    closedCount: number;
    openingFloatFCFA: number;
    totalCashInFCFA: number;
    totalCashOutFCFA: number;
    totalRefundsFCFA: number;
    expectedCashFCFA: number;
    countedCashFCFA: number;
    varianceFCFA: number;
  };
  items: CashClosureHistoryItem[];
}
