import type { Database } from '../../config/database.js';
import { CashCloseService } from './cash-close-service.js';
import { CashExpenseService } from './cash-expense-service.js';
import { CashHistoryService } from './cash-history-service.js';
import { CashOpenService } from './cash-open-service.js';
import { CashPaymentService } from './cash-payment-service.js';
import { CashPayoutService } from './cash-payout-service.js';
import { CashRefundService } from './cash-refund-service.js';
import type {
  CashCloseCommand,
  CashCloseResult,
  CashExpenseCommand,
  CashExpenseResult,
  CashHistoryQuery,
  CashClosuresHistoryResponse,
  CashOpenCommand,
  CashOpenResult,
  CashPaymentCommand,
  CashPaymentResult,
  CashPayoutsCommand,
  CashPayoutsResult,
  CashRefundCommand,
  CashRefundResult,
} from './cash-types.js';

export class CashService {
  private readonly openService: CashOpenService;
  private readonly paymentService: CashPaymentService;
  private readonly refundService: CashRefundService;
  private readonly expenseService: CashExpenseService;
  private readonly payoutService: CashPayoutService;
  private readonly closeService: CashCloseService;
  private readonly historyService: CashHistoryService;

  constructor(db: Database) {
    this.openService = new CashOpenService(db);
    this.paymentService = new CashPaymentService(db);
    this.refundService = new CashRefundService(db);
    this.expenseService = new CashExpenseService(db);
    this.payoutService = new CashPayoutService(db);
    this.closeService = new CashCloseService(db);
    this.historyService = new CashHistoryService(db);
  }

  open(command: CashOpenCommand): Promise<CashOpenResult> {
    return this.openService.open(command);
  }

  payment(command: CashPaymentCommand): Promise<CashPaymentResult> {
    return this.paymentService.payment(command);
  }

  refund(command: CashRefundCommand): Promise<CashRefundResult> {
    return this.refundService.refund(command);
  }

  expense(command: CashExpenseCommand): Promise<CashExpenseResult> {
    return this.expenseService.expense(command);
  }

  payouts(command: CashPayoutsCommand): Promise<CashPayoutsResult> {
    return this.payoutService.payouts(command);
  }

  close(command: CashCloseCommand): Promise<CashCloseResult> {
    return this.closeService.close(command);
  }

  history(query: CashHistoryQuery): Promise<CashClosuresHistoryResponse> {
    return this.historyService.history(query);
  }
}