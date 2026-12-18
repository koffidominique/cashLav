export type ExpenseCategory =
  | 'PRODUITS'
  | 'CARBURANT_GROUPE'
  | 'EAU_SODECI'
  | 'AVANCE_LAVEUR'
  | 'DIVERS';

export interface CashDenominationCount {
  b10000: number;
  b5000: number;
  b2000: number;
  b1000: number;
  b500: number;
  coins: number;
}

export interface CashOpenCommand {
  tenantId: string;
  stationId: string;
  openingFloatFCFA: number;
  operatorName: string;
  idempotencyKey?: string | undefined;
}

export interface CashPaymentCommand {
  tenantId: string;
  stationId: string;
  ticketId: string;
  cashReceivedFCFA: number;
  operatorName: string;
  idempotencyKey?: string | undefined;
}

export interface CashRefundCommand {
  tenantId: string;
  stationId: string;
  parentEntryId: string;
  amountFCFA: number;
  reason: string;
  operatorName: string;
  idempotencyKey?: string | undefined;
}

export interface CashExpenseCommand {
  tenantId: string;
  stationId: string;
  category: ExpenseCategory;
  description: string;
  amountFCFA: number;
  washerId?: string | undefined;
  operatorName: string;
  idempotencyKey?: string | undefined;
}

export interface CashPayoutItem {
  washerId: string;
  commissionSettledFCFA: number;
  tipFromDrawerFCFA: number;
  label?: string | undefined;
}

export interface CashPayoutsCommand {
  tenantId: string;
  stationId: string;
  payouts: CashPayoutItem[];
  note?: string | undefined;
  operatorName: string;
  idempotencyKey?: string | undefined;
}

export interface CashCloseCommand {
  tenantId: string;
  stationId: string;
  countedCashFCFA: number;
  denominations?: CashDenominationCount | undefined;
  operatorName: string;
  idempotencyKey?: string | undefined;
}

export interface CashOpenResult {
  ok: boolean;
  sessionId: string;
  openingFloatFCFA: number;
  status: 'OUVERTE';
  openedAt: string;
}

export interface CashPaymentResult {
  ok: boolean;
  ticketId: string;
  ticketNumber: string;
  totalFCFA: number;
  cashReceivedFCFA: number;
  changeReturnedFCFA: number;
  sessionId: string;
  paidAt: string;
  commissionFCFA: number;
  ledgerEntryId: string;
}

export interface CashRefundResult {
  ok: boolean;
  refundId: string;
  amountFCFA: number;
  sessionId: string;
}

export interface CashExpenseResult {
  ok: boolean;
  expenseId: string;
  amountFCFA: number;
  sessionId: string;
}

export interface CashPayoutsResult {
  ok: boolean;
  totalPayoutsFCFA: number;
  sessionId: string;
  payoutIds: string[];
}

export interface CashCloseResult {
  ok: boolean;
  sessionId: string;
  status: 'CLOTUREE';
  closedAt: string;
  expectedCashFCFA: number;
  declaredCashFCFA: number;
  varianceFCFA: number;
  totalCashInFCFA: number;
  totalCashOutFCFA: number;
  totalRefundsFCFA: number;
  denominations?: CashDenominationCount | undefined;
}

export interface CashLedgerEntry {
  id: string;
  tenantId: string;
  stationId: string;
  sessionId: string;
  ticketId?: string;
  expenseCategory?: ExpenseCategory;
  washerId?: string | undefined;
  entryType:
    | 'OPENING_FLOAT'
    | 'PAYMENT_IN'
    | 'EXPENSE_OUT'
    | 'REFUND_OUT'
    | 'COMPENSATION_ADJUSTMENT';
  direction: 'IN' | 'OUT';
  amountFCFA: number;
  cashReceivedFCFA: number;
  changeReturnedFCFA: number;
  reason: string;
  parentEntryId?: string;
  idempotencyKey: string;
  operatorName: string;
  createdAt: string;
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
  denominations?: CashDenominationCount | undefined;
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

export interface CashHistoryQuery {
  tenantId: string;
  stationId: string;
  stationIds: string[];
  role: 'SUPERADMIN' | 'OWNER' | 'MANAGER' | 'CASHIER';
  dateFrom?: string | undefined;
  dateTo?: string | undefined;
  status?: 'ALL' | 'CLOTUREE' | 'OUVERTE' | undefined;
  onlyVariance?: boolean | undefined;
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