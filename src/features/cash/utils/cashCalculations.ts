import type { CashDenominationCount } from '../../../types/erp.ts';

export const CFA_BILLS = [1000, 2000, 5000, 10000, 15000, 20000] as const;

export const CFA_QUICK_DELTAS = [500, 1000, 2000, 5000] as const;

export const CFA_DENOM_FIELDS: Array<{
  key: keyof CashDenominationCount;
  label: string;
  shortLabel: string;
  unitValue: number;
}> = [
  { key: 'b10000', label: 'Billets 10 000', shortLabel: '10 000', unitValue: 10000 },
  { key: 'b5000', label: 'Billets 5 000', shortLabel: '5 000', unitValue: 5000 },
  { key: 'b2000', label: 'Billets 2 000', shortLabel: '2 000', unitValue: 2000 },
  { key: 'b1000', label: 'Billets 1 000', shortLabel: '1 000', unitValue: 1000 },
  { key: 'b500', label: 'Billets 500', shortLabel: '500', unitValue: 500 },
  { key: 'coins', label: 'Pièces (FCFA)', shortLabel: 'Monnaie', unitValue: 1 },
];

export function computeCountedFromDenoms(denoms: CashDenominationCount): number {
  return (
    denoms.b10000 * 10000 +
    denoms.b5000 * 5000 +
    denoms.b2000 * 2000 +
    denoms.b1000 * 1000 +
    denoms.b500 * 500 +
    denoms.coins
  );
}

export interface CashVarianceSummary {
  varianceFCFA: number;
  absVarianceFCFA: number;
  status: 'EXACT' | 'SURPLUS' | 'SHORTAGE';
  severity: 'ok' | 'warn' | 'critical';
  label: string;
}

export function computeCashVariance(
  countedFCFA: number,
  expectedFCFA: number,
): CashVarianceSummary {
  const varianceFCFA = Math.round(countedFCFA - expectedFCFA);
  const absVarianceFCFA = Math.abs(varianceFCFA);
  if (varianceFCFA === 0) {
    return {
      varianceFCFA: 0,
      absVarianceFCFA: 0,
      status: 'EXACT',
      severity: 'ok',
      label: 'Caisse équilibrée (écart 0 FCFA)',
    };
  }
  const severity: 'warn' | 'critical' = absVarianceFCFA >= 2000 ? 'critical' : 'warn';
  if (varianceFCFA > 0) {
    return {
      varianceFCFA,
      absVarianceFCFA,
      status: 'SURPLUS',
      severity,
      label: `Excédent de caisse`,
    };
  }
  return {
    varianceFCFA,
    absVarianceFCFA,
    status: 'SHORTAGE',
    severity,
    label: `Manquant en caisse`,
  };
}
