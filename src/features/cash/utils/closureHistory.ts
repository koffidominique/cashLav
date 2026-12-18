import type { CashClosureHistoryItem, CashClosuresHistoryResponse } from '../../../types/erp.ts';

export function isoDateDaysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString().slice(0, 10);
}

export function aggregateClosureTotals(items: CashClosureHistoryItem[]): CashClosuresHistoryResponse['totals'] {
  return items.reduce(
    (acc, item) => {
      const s = item.session;
      acc.sessionsCount += 1;
      if (s.status === 'CLOTUREE') acc.closedCount += 1;
      acc.openingFloatFCFA += s.openingFloatFCFA;
      acc.totalCashInFCFA += s.totalCashInFCFA;
      acc.totalCashOutFCFA += s.totalCashOutFCFA;
      acc.totalRefundsFCFA += s.totalRefundsFCFA;
      acc.expectedCashFCFA += s.expectedCashFCFA;
      acc.countedCashFCFA += typeof s.countedCashFCFA === 'number' ? s.countedCashFCFA : s.expectedCashFCFA;
      acc.varianceFCFA += s.varianceFCFA ?? 0;
      return acc;
    },
    {
      sessionsCount: 0,
      closedCount: 0,
      openingFloatFCFA: 0,
      totalCashInFCFA: 0,
      totalCashOutFCFA: 0,
      totalRefundsFCFA: 0,
      expectedCashFCFA: 0,
      countedCashFCFA: 0,
      varianceFCFA: 0,
    }
  );
}

