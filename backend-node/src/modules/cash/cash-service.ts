export interface CashOpenRequest {
  openingFloatFCFA: number;
}

export interface CashOpenResponse {
  ok: boolean;
  sessionId: string;
  openingFloatFCFA: number;
  status: string;
  openedAt: string;
}

export interface CashPaymentRequest {
  ticketId: string;
  cashReceivedFCFA: number;
}

export interface CashPaymentResponse {
  ok: boolean;
  ticketId: string;
  ticketNumber: string;
  totalFCFA: number;
  cashReceivedFCFA: number;
  changeReturnedFCFA: number;
  sessionId: string;
  paidAt: string;
}

export interface CashRefundRequest {
  parentEntryId: string;
  amountFCFA: number;
  reason: string;
}

export interface CashRefundResponse {
  ok: boolean;
  refundId: string;
  amountFCFA: number;
  sessionId: string;
}

export interface CashExpenseRequest {
  category: string;
  description: string;
  amountFCFA: number;
  washerId?: string;
}

export interface CashExpenseResponse {
  ok: boolean;
  expenseId: string;
  amountFCFA: number;
  sessionId: string;
}

export interface CashWasherPayout {
  washerId: string;
  commissionSettledFCFA: number;
  tipFromDrawerFCFA: number;
  label?: string;
}

export interface CashWasherPayoutsRequest {
  payouts: CashWasherPayout[];
  note?: string;
}

export interface CashWasherPayoutsResponse {
  ok: boolean;
  totalPayoutsFCFA: number;
  sessionId: string;
}

export interface CashCloseRequest {
  declaredCashFCFA: number;
  closingNotes?: string;
}

export interface CashCloseResponse {
  ok: boolean;
  sessionId: string;
  status: string;
  closedAt: string;
  expectedCashFCFA: number;
  declaredCashFCFA: number;
  varianceFCFA: number;
}

export class CashService {
  private static generateId(): string {
    return (
      "00000000-0000-0000-0000-" +
      Math.random().toString(16).slice(2, 14).padStart(12, "0")
    );
  }

  static async open(req: CashOpenRequest): Promise<CashOpenResponse> {
    if (req.openingFloatFCFA <= 0) {
      throw new Error("Fond de caisse doit être strictement positif");
    }

    const now = new Date().toISOString();
    const sessionId = CashService.generateId();

    return {
      ok: true,
      sessionId,
      openingFloatFCFA: req.openingFloatFCFA,
      status: "OUVERTE",
      openedAt: now,
    };
  }

  static async payment(req: CashPaymentRequest): Promise<CashPaymentResponse> {
    const now = new Date().toISOString();
    const sessionId = CashService.generateId();
    const ticketTotal = 5000;
    const changeReturned = req.cashReceivedFCFA - ticketTotal;

    return {
      ok: true,
      ticketId: req.ticketId,
      ticketNumber: "TK-" + Date.now().toString().slice(-6),
      totalFCFA: ticketTotal,
      cashReceivedFCFA: req.cashReceivedFCFA,
      changeReturnedFCFA: Math.max(0, changeReturned),
      sessionId,
      paidAt: now,
    };
  }

  static async refund(req: CashRefundRequest): Promise<CashRefundResponse> {
    const refundId = CashService.generateId();
    const sessionId = CashService.generateId();

    return {
      ok: true,
      refundId,
      amountFCFA: req.amountFCFA,
      sessionId,
    };
  }

  static async expense(req: CashExpenseRequest): Promise<CashExpenseResponse> {
    const expenseId = CashService.generateId();
    const sessionId = CashService.generateId();

    return {
      ok: true,
      expenseId,
      amountFCFA: req.amountFCFA,
      sessionId,
    };
  }

  static async washerPayouts(
    req: CashWasherPayoutsRequest,
  ): Promise<CashWasherPayoutsResponse> {
    const sessionId = CashService.generateId();
    const totalPayouts = req.payouts.reduce(
      (sum, p) => sum + p.commissionSettledFCFA + p.tipFromDrawerFCFA,
      0,
    );

    return {
      ok: true,
      totalPayoutsFCFA: totalPayouts,
      sessionId,
    };
  }

  static async close(req: CashCloseRequest): Promise<CashCloseResponse> {
    const now = new Date().toISOString();
    const sessionId = CashService.generateId();
    const expectedCash = 150000;
    const variance = req.declaredCashFCFA - expectedCash;

    return {
      ok: true,
      sessionId,
      status: "FERMEE",
      closedAt: now,
      expectedCashFCFA: expectedCash,
      declaredCashFCFA: req.declaredCashFCFA,
      varianceFCFA: variance,
    };
  }

  static async getClosuresHistory(): Promise<{ closures: any[] }> {
    return {
      closures: [
        {
          id: CashService.generateId(),
          openedAt: new Date(Date.now() - 86400000).toISOString(),
          closedAt: new Date(Date.now() - 82800000).toISOString(),
          openingFloatFCFA: 50000,
          expectedCashFCFA: 185000,
          declaredCashFCFA: 184500,
          varianceFCFA: -500,
          status: "FERMEE",
        },
      ],
    };
  }
}
