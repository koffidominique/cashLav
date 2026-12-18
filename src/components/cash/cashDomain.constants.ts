import type { CashDenominationCount, ExpenseCategory } from "../../types/erp.ts";

export const EMPTY_DENOMINATIONS: CashDenominationCount = {
  b10000: 0,
  b5000: 0,
  b2000: 0,
  b1000: 0,
  b500: 0,
  coins: 0,
};

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'PRODUITS',
  'CARBURANT_GROUPE',
  'EAU_SODECI',
  'AVANCE_LAVEUR',
  'DIVERS',
];

export const ENTRY_TYPE_LABELS: Record<string, string> = {
  OPENING_FLOAT: 'Fond initial',
  PAYMENT_IN: 'Encaissement',
  EXPENSE_OUT: 'Sortie / Dépense',
  REFUND_OUT: 'Remboursement',
  COMPENSATION_ADJUSTMENT: 'Ajustement',
};
