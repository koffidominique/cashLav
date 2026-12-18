import React from 'react';
import { AlertTriangle, CheckCircle2, Info } from 'lucide-react';
import { computeCashVariance } from '../utils/cashCalculations.ts';
import { formatFCFA } from '../../../types/erp.ts';

interface CashVarianceBannerProps {
  countedFCFA: number;
  expectedFCFA: number;
  compact?: boolean;
}

export const CashVarianceBanner: React.FC<CashVarianceBannerProps> = ({
  countedFCFA,
  expectedFCFA,
  compact = false,
}) => {
  const variance = computeCashVariance(countedFCFA, expectedFCFA);

  const toneClass =
    variance.status === 'EXACT'
      ? 'bg-emerald-500/12 border-emerald-500/35 text-emerald-600 dark:text-emerald-400'
      : variance.severity === 'critical'
        ? 'bg-rose-500/12 border-rose-500/40 text-rose-600 dark:text-rose-400'
        : 'bg-amber-500/12 border-amber-500/40 text-amber-600 dark:text-amber-300';

  const Icon =
    variance.status === 'EXACT'
      ? CheckCircle2
      : variance.severity === 'critical'
        ? AlertTriangle
        : Info;

  return (
    <div
      role="status"
      className={`rounded-xl border flex items-center justify-between gap-2 ${
        compact ? 'px-2.5 py-1.5 text-[11px]' : 'px-3.5 py-2.5 text-xs'
      } font-medium ${toneClass}`}
    >
      <span className="inline-flex items-center gap-1.5">
        <Icon className="w-4 h-4 shrink-0" />
        <span>
          {variance.status === 'EXACT'
            ? variance.label
            : `${variance.label} : ${variance.varianceFCFA > 0 ? '+' : '-'}${formatFCFA(variance.absVarianceFCFA)}`}
        </span>
      </span>
      <span className="font-mono tabular-nums font-semibold shrink-0">
        {variance.status === 'EXACT'
          ? 'OK'
          : variance.severity === 'critical'
            ? 'Écart critique'
            : 'À vérifier'}
      </span>
    </div>
  );
};
