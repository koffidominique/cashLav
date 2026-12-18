import type { CashDenominationCount } from "../../types/erp.ts";

export type ExpenseCategory = 'PRODUITS' | 'CARBURANT_GROUPE' | 'EAU_SODECI' | 'AVANCE_LAVEUR' | 'DIVERS';

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
  'PRODUITS': 'Produits',
  'CARBURANT_GROUPE': 'Carburant',
  'EAU_SODECI': 'Eau Sodeci',
  'AVANCE_LAVEUR': 'Avance laveur',
  'DIVERS': 'Divers',
};

export const ENTRY_TYPE_LABELS: Record<string, string> = {
  OPENING_FLOAT: 'Fond initial',
  PAYMENT_IN: 'Encaissement',
  EXPENSE_OUT: 'Sortie / Dépense',
  REFUND_OUT: 'Remboursement',
  COMPENSATION_ADJUSTMENT: 'Ajustement',
};

export const EMPTY_DENOMINATIONS: CashDenominationCount = {
  b10000: 0,
  b5000: 0,
  b2000: 0,
  b1000: 0,
  b500: 0,
  coins: 0,
};
