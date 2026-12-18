import React from 'react';
import { motion } from 'framer-motion';
import { Banknote, ShieldCheck, WifiOff } from 'lucide-react';
import { type CFABreakdown, formatBreakdownCompact } from '../../../lib/cfaRounding.ts';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import { formatFCFA } from '../../../types/erp.ts';
import type { WasherPayoutAllocation, WasherRowStats } from '../utils/washerPayoutPdf.ts';

interface WasherPayoutTotals {
  rawTotalSum: number;
  roundedTotalSum: number;
  roundingVariance: number;
  totalCommissions: number;
  totalTips: number;
  drawerDebit: number;
  aggregatedBreakdown: CFABreakdown;
}

interface WasherPayoutTableProps {
  rows: WasherRowStats[];
  effectiveSelectedIds: string[];
  allocationRows: WasherPayoutAllocation[];
  totals: WasherPayoutTotals;
  isOnline: boolean;
  hasOpenSession: boolean;
  submitting: boolean;
  onToggleWasher: (id: string) => void;
  onConfirmPayout: () => void;
}

export const WasherPayoutTable: React.FC<WasherPayoutTableProps> = ({
  rows,
  effectiveSelectedIds,
  allocationRows,
  totals,
  isOnline,
  hasOpenSession,
  submitting,
  onToggleWasher,
  onConfirmPayout,
}) => {
  return (
    <>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
              <th className="py-2.5 pr-3 font-medium">Présent</th>
              <th className="py-2.5 pr-3 font-medium">Laveur</th>
              <th className="py-2.5 px-3 text-right font-medium">Comm. nette</th>
              <th className="py-2.5 px-3 text-right font-medium">Pourboire brut</th>
              <th className="py-2.5 px-3 text-right font-medium">Arrondi</th>
              <th className="py-2.5 px-3 text-right font-medium">Net à remettre</th>
              <th className="py-2.5 pl-3 font-medium">Billets & pièces FCFA</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {rows.map((w) => {
              const checked = effectiveSelectedIds.includes(w.id);
              const alloc = allocationRows.find((a) => a.id === w.id);
              return (
                <tr
                  key={w.id}
                  className={`transition-colors ${
                    checked ? 'hover:bg-slate-50/70 dark:hover:bg-white/[0.02]' : 'opacity-45'
                  }`}
                >
                  <td className="py-3 pr-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => onToggleWasher(w.id)}
                      aria-label={`Inclure ${w.fullName}`}
                      className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
                    />
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-slate-900 dark:text-white">{w.fullName}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {w.washCount} lav. · {formatFCFA(w.generatedRevenueFCFA)}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {alloc ? formatFCFA(alloc.commissionDue) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-cyan-600 dark:text-cyan-400 whitespace-nowrap">
                    {alloc ? formatFCFA(alloc.rawTipShare) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {alloc ? (
                      <span
                        className={
                          alloc.roundingDelta > 0
                            ? 'text-emerald-500'
                            : alloc.roundingDelta < 0
                              ? 'text-amber-500'
                              : 'text-slate-400'
                        }
                      >
                        {alloc.roundingDelta > 0 ? `+${alloc.roundingDelta}` : alloc.roundingDelta} F
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-500 whitespace-nowrap">
                    {alloc ? formatFCFA(alloc.roundedTotal) : '0 FCFA'}
                  </td>
                  <td className="py-3 pl-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {alloc ? formatBreakdownCompact(alloc.breakdown) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              Total enveloppes :{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {formatFCFA(totals.roundedTotalSum)}
              </strong>
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Sortie tiroir caisse : {formatFCFA(totals.drawerDebit)}
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Écart d’arrondi : {totals.roundingVariance >= 0 ? '+' : ''}
              {totals.roundingVariance} FCFA
            </span>
          </div>
          <div className="text-xs text-cyan-600 dark:text-cyan-400 font-mono">
            Coupures à préparer : {formatBreakdownCompact(totals.aggregatedBreakdown)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isOnline && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-500 font-medium">
              <WifiOff className="w-3.5 h-3.5" /> Hors-ligne
            </span>
          )}
          <motion.button
            whileHover={BUTTON_HOVER}
            whileTap={BUTTON_TAP}
            type="button"
            disabled={submitting || !isOnline || !hasOpenSession || totals.drawerDebit <= 0}
            onClick={onConfirmPayout}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs sm:text-sm font-semibold erp-cta-emerald inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {submitting ? (
              <span>Journalisation...</span>
            ) : (
              <>
                <Banknote className="w-4 h-4" />
                <span>Valider sortie caisse ({formatFCFA(totals.drawerDebit)})</span>
              </>
            )}
          </motion.button>
        </div>
      </div>

      {!hasOpenSession && (
        <div className="text-[11px] text-amber-500 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Ouvrez la caisse espèces sur cette station pour comptabiliser la sortie dans le grand livre.</span>
        </div>
      )}
    </>
  );
};
