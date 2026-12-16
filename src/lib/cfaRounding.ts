export type RoundingStepFCFA = 50 | 100 | 250 | 500;
export type RoundingMode = 'nearest' | 'up' | 'down';

export interface CFADenomPiece {
  denom: number;
  count: number;
  kind: 'billet' | 'piece';
  subtotalFCFA: number;
}

export interface CFABreakdown {
  totalFCFA: number;
  items: CFADenomPiece[];
  remainderFCFA: number;
}

// Standard BCEAO XOF (FCFA) cash denominations in Côte d'Ivoire
export const CFA_DENOMINATIONS: Array<{ denom: number; kind: 'billet' | 'piece' }> = [
  { denom: 10000, kind: 'billet' },
  { denom: 5000, kind: 'billet' },
  { denom: 2000, kind: 'billet' },
  { denom: 1000, kind: 'billet' },
  { denom: 500, kind: 'billet' },
  { denom: 250, kind: 'piece' },
  { denom: 200, kind: 'piece' },
  { denom: 100, kind: 'piece' },
  { denom: 50, kind: 'piece' },
  { denom: 25, kind: 'piece' },
  { denom: 10, kind: 'piece' },
  { denom: 5, kind: 'piece' },
];

export function roundAmountFCFA(
  amount: number,
  step: RoundingStepFCFA,
  mode: RoundingMode
): number {
  if (amount <= 0) return 0;
  if (mode === 'up') {
    return Math.ceil(amount / step) * step;
  }
  if (mode === 'down') {
    return Math.floor(amount / step) * step;
  }
  return Math.round(amount / step) * step;
}

export function breakdownFCFA(amountFCFA: number): CFABreakdown {
  let remaining = Math.max(0, Math.round(amountFCFA));
  const items: CFADenomPiece[] = [];

  for (const d of CFA_DENOMINATIONS) {
    if (remaining >= d.denom) {
      const count = Math.floor(remaining / d.denom);
      if (count > 0) {
        items.push({
          denom: d.denom,
          count,
          kind: d.kind,
          subtotalFCFA: count * d.denom,
        });
        remaining -= count * d.denom;
      }
    }
  }

  return {
    totalFCFA: Math.max(0, Math.round(amountFCFA)),
    items,
    remainderFCFA: remaining,
  };
}

export function aggregateBreakdowns(breakdowns: CFABreakdown[]): CFABreakdown {
  const counts = new Map<number, number>();
  let totalFCFA = 0;
  let remainderFCFA = 0;

  for (const b of breakdowns) {
    totalFCFA += b.totalFCFA;
    remainderFCFA += b.remainderFCFA;
    for (const item of b.items) {
      counts.set(item.denom, (counts.get(item.denom) ?? 0) + item.count);
    }
  }

  const items: CFADenomPiece[] = [];
  for (const d of CFA_DENOMINATIONS) {
    const count = counts.get(d.denom) ?? 0;
    if (count > 0) {
      items.push({
        denom: d.denom,
        count,
        kind: d.kind,
        subtotalFCFA: count * d.denom,
      });
    }
  }

  return {
    totalFCFA,
    items,
    remainderFCFA,
  };
}

export function formatBreakdownCompact(breakdown: CFABreakdown): string {
  if (breakdown.items.length === 0) return '0 FCFA';
  return breakdown.items
    .map((i) => `${i.count}×${new Intl.NumberFormat('fr-FR').format(i.denom)}`)
    .join(' · ');
}
