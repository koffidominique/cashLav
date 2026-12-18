import React from 'react';
import { motion } from 'framer-motion';
import { Calculator } from 'lucide-react';
import { type RoundingMode, type RoundingStepFCFA } from '../../../lib/cfaRounding.ts';
import { SPRING_SNAPPY } from '../../../lib/motion.ts';
import type { SplitStrategy } from '../utils/washerPayoutPdf.ts';

interface WasherPayoutControlsProps {
  tipPoolFCFA: number;
  onChangeTipPool: (value: number) => void;
  splitStrategy: SplitStrategy;
  onChangeSplitStrategy: (strategy: SplitStrategy) => void;
  includeCommissions: boolean;
  onChangeIncludeCommissions: (checked: boolean) => void;
  tipsFromDrawer: boolean;
  onChangeTipsFromDrawer: (checked: boolean) => void;
  roundingStep: RoundingStepFCFA;
  onChangeRoundingStep: (step: RoundingStepFCFA) => void;
  roundingMode: RoundingMode;
  onChangeRoundingMode: (mode: RoundingMode) => void;
}

const ROUNDING_STEPS: RoundingStepFCFA[] = [50, 100, 250, 500];
const TIP_PRESETS = [2000, 5000, 10000, 15000];

export const WasherPayoutControls: React.FC<WasherPayoutControlsProps> = ({
  tipPoolFCFA,
  onChangeTipPool,
  splitStrategy,
  onChangeSplitStrategy,
  includeCommissions,
  onChangeIncludeCommissions,
  tipsFromDrawer,
  onChangeTipsFromDrawer,
  roundingStep,
  onChangeRoundingStep,
  roundingMode,
  onChangeRoundingMode,
}) => {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <div className="lg:col-span-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 space-y-3">
        <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
          Cagnotte pourboires à répartir (FCFA)
        </label>
        <input
          type="number"
          min={0}
          step={500}
          value={tipPoolFCFA}
          onChange={(e) => onChangeTipPool(Math.max(0, Math.round(Number(e.target.value) || 0)))}
          className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3.5 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
        />
        <div className="grid grid-cols-4 gap-1.5">
          {TIP_PRESETS.map((amt) => (
            <motion.button
              key={amt}
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={() => onChangeTipPool(amt)}
              className={`min-h-[34px] rounded-lg text-[11px] font-mono tabular-nums font-medium border cursor-pointer ${
                tipPoolFCFA === amt
                  ? 'bg-emerald-500/15 border-emerald-500 text-emerald-500'
                  : 'bg-white dark:bg-[#131A26] erp-surface-sub text-slate-600 dark:text-slate-300'
              }`}
            >
              {amt / 1000}k
            </motion.button>
          ))}
        </div>
      </div>

      <div className="lg:col-span-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 space-y-3">
        <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
          Règle de partage des pourboires
        </div>
        <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub">
          {(
            [
              { id: 'EQUAL', label: 'Équitable' },
              { id: 'WASH_COUNT', label: 'Lavages' },
              { id: 'REVENUE', label: 'CA généré' },
            ] as const
          ).map((opt) => {
            const active = splitStrategy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangeSplitStrategy(opt.id)}
                className={`relative min-h-[34px] rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                  active
                    ? 'text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="payout-strategy-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-cyan-500/15 border border-cyan-500/35"
                  />
                )}
                <span className="relative z-10">{opt.label}</span>
              </button>
            );
          })}
        </div>

        <div className="space-y-2 pt-1">
          <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
            <span>Inclure commissions nettes dues</span>
            <input
              type="checkbox"
              checked={includeCommissions}
              onChange={(e) => onChangeIncludeCommissions(e.target.checked)}
              className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
            <span>Décaisser les pourboires du tiroir</span>
            <input
              type="checkbox"
              checked={tipsFromDrawer}
              onChange={(e) => onChangeTipsFromDrawer(e.target.checked)}
              className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
            />
          </label>
        </div>
      </div>

      <div className="lg:col-span-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Arrondi coupures FCFA
          </span>
          <Calculator className="w-3.5 h-3.5 text-cyan-500" />
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {ROUNDING_STEPS.map((step) => (
            <motion.button
              key={step}
              whileTap={{ scale: 0.95 }}
              type="button"
              onClick={() => onChangeRoundingStep(step)}
              className={`min-h-[36px] rounded-lg text-[11px] font-mono tabular-nums font-semibold border cursor-pointer ${
                roundingStep === step
                  ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300'
                  : 'bg-white dark:bg-[#131A26] erp-surface-sub text-slate-600 dark:text-slate-300'
              }`}
            >
              {step} F
            </motion.button>
          ))}
        </div>

        <div className="grid grid-cols-3 gap-1.5">
          {(
            [
              { id: 'nearest', label: 'Proche' },
              { id: 'up', label: 'Supérieur' },
              { id: 'down', label: 'Inférieur' },
            ] as const
          ).map((m) => (
            <button
              key={m.id}
              type="button"
              onClick={() => onChangeRoundingMode(m.id)}
              className={`min-h-[34px] rounded-lg text-[11px] font-medium border cursor-pointer ${
                roundingMode === m.id
                  ? 'bg-slate-900 dark:bg-[#1E293B] border-white/15 text-white'
                  : 'bg-white dark:bg-[#131A26] erp-surface-sub text-slate-500 dark:text-slate-400'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
