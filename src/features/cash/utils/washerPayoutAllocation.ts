import { aggregateBreakdowns, breakdownFCFA, roundAmountFCFA, type RoundingMode, type RoundingStepFCFA } from '../../../lib/cfaRounding.ts';
import type { SplitStrategy, WasherPayoutAllocation, WasherRowStats } from './washerPayoutPdf.ts';

export function allocateWasherPayouts({ rows, effectiveSelectedIds, splitStrategy, tipPoolFCFA, includeCommissions, roundingStep, roundingMode }: {
  rows: WasherRowStats[]; effectiveSelectedIds: string[]; splitStrategy: SplitStrategy;
  tipPoolFCFA: number; includeCommissions: boolean; roundingStep: RoundingStepFCFA; roundingMode: RoundingMode;
}): WasherPayoutAllocation[] {
    const activeRows = rows.filter((r) => effectiveSelectedIds.includes(r.id));
    if (activeRows.length === 0) return [];

    const totalWeight =
      splitStrategy === 'WASH_COUNT'
        ? activeRows.reduce((s, r) => s + r.washCount, 0)
        : splitStrategy === 'REVENUE'
          ? activeRows.reduce((s, r) => s + r.generatedRevenueFCFA, 0)
          : activeRows.length;

    return activeRows.map((r) => {
      const weight =
        splitStrategy === 'WASH_COUNT'
          ? r.washCount
          : splitStrategy === 'REVENUE'
            ? r.generatedRevenueFCFA
            : 1;
      const shareRatio = totalWeight > 0 ? weight / totalWeight : 1 / activeRows.length;
      const rawTipShare = Math.round(tipPoolFCFA * shareRatio);
      const commissionDue = includeCommissions ? Math.max(0, r.netDue) : 0;
      const rawTotal = commissionDue + rawTipShare;
      const roundedTotal = roundAmountFCFA(rawTotal, roundingStep, roundingMode);
      const commissionSettled = includeCommissions ? Math.min(commissionDue, roundedTotal) : 0;

      return {
        ...r,
        commissionDue,
        rawTipShare,
        rawTotal,
        roundedTotal,
        roundingDelta: roundedTotal - rawTotal,
        commissionSettled,
        tipSettled: Math.max(0, roundedTotal - commissionSettled),
        breakdown: breakdownFCFA(roundedTotal),
      };
    });
}

export function calculatePayoutTotals(allocationRows: WasherPayoutAllocation[], tipsFromDrawer: boolean) {
    const rawTotalSum = allocationRows.reduce((s, r) => s + r.rawTotal, 0);
    const roundedTotalSum = allocationRows.reduce((s, r) => s + r.roundedTotal, 0);
    return {
      rawTotalSum,
      roundedTotalSum,
      roundingVariance: roundedTotalSum - rawTotalSum,
      totalCommissions: allocationRows.reduce((s, r) => s + r.commissionSettled, 0),
      totalTips: allocationRows.reduce((s, r) => s + r.tipSettled, 0),
      drawerDebit: allocationRows.reduce(
        (s, r) => s + r.commissionSettled + (tipsFromDrawer ? r.tipSettled : 0),
        0
      ),
      aggregatedBreakdown: aggregateBreakdowns(allocationRows.map((r) => r.breakdown)),
    };
}
