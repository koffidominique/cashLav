import type { SessionContext } from '../lib/api.ts';
import type { ReceiptDocumentData } from '../lib/receiptExport.ts';
import type {
  CashDenominationCount, CashLedgerEntry, ExpenseCategory, UserRole, WashTicket, WorkspaceSnapshot,
} from '../types/erp.ts';

export interface CashRegisterViewProps {
  workspace: WorkspaceSnapshot;
  sessionCtx: SessionContext;
  actorRole: UserRole;
  queuedTicketIds?: Set<string>;
  onOpenRegister: (openingFloatFCFA: number, idempotencyKey: string) => Promise<void>;
  onAddExpense: (
    payload: {
      category: ExpenseCategory;
      description: string;
      amountFCFA: number;
      washerId?: string;
    },
    idempotencyKey: string
  ) => Promise<void>;
  onRefund: (
    payload: { parentEntryId: string; amountFCFA: number; reason: string },
    idempotencyKey: string
  ) => Promise<void>;
  onCloseRegister: (
    payload: { countedCashFCFA?: number; denominations?: CashDenominationCount },
    idempotencyKey: string
  ) => Promise<void>;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
  onOpenNewTicket: () => void;
}

export const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'PRODUITS',
  'CARBURANT_GROUPE',
  'EAU_SODECI',
  'AVANCE_LAVEUR',
  'DIVERS',
];

export const ENTRY_TYPE_LABELS: Record<CashLedgerEntry['entryType'], string> = {
  OPENING_FLOAT: 'Fond initial',
  PAYMENT_IN: 'Encaissement',
  EXPENSE_OUT: 'Sortie / Dépense',
  REFUND_OUT: 'Remboursement',
  COMPENSATION_ADJUSTMENT: 'Ajustement',
};

export const EMPTY_DENOMS: CashDenominationCount = {
  b10000: 0,
  b5000: 0,
  b2000: 0,
  b1000: 0,
  b500: 0,
  coins: 0,
};
