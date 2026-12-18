import React from 'react';
import { motion } from 'framer-motion';
import { X } from 'lucide-react';
import { BUTTON_TAP, MODAL_BACKDROP, MODAL_PANEL } from '../../../lib/motion.ts';
import { formatFCFA, type CashDenominationCount } from '../../../types/erp.ts';
import { CFA_DENOM_FIELDS } from '../utils/cashCalculations.ts';
import { CashVarianceBanner } from './CashVarianceBanner.tsx';

export const MobileCashCountingCard: React.FC<{
  denoms: CashDenominationCount;
  counted: number;
  expected: number;
  onUpdateDenom: (key: keyof CashDenominationCount, delta: number) => void;
  onResetDenoms: () => void;
  onOpenClose: () => void;
}> = ({ denoms, counted, expected, onUpdateDenom, onResetDenoms, onOpenClose }) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    className="px-4 mt-3 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-3 space-y-3"
  >
    <div className="flex items-center justify-between px-1 py-1.5 border-b border-slate-100 dark:border-white/[0.06]">
      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Billetage de clôture</span>
      <button type="button" onClick={onResetDenoms} className="text-[10px] text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer">
        Réinitialiser
      </button>
    </div>

    <div className="grid grid-cols-3 gap-1.5">
      {CFA_DENOM_FIELDS.map((d) => {
        const step = d.key === 'coins' ? 500 : 1;
        return (
          <div key={d.key} className="flex flex-col items-center gap-1 rounded-xl bg-slate-50 dark:bg-[#0B0F17] p-2">
            <button
              type="button"
              onClick={() => onUpdateDenom(d.key, step)}
              className="min-h-[30px] w-full rounded-lg bg-white dark:bg-[#131A26] erp-surface-sub text-[10px] font-semibold text-slate-900 dark:text-white cursor-pointer"
            >
              +{d.key === 'coins' ? '500' : '1'}
            </button>
            <span className={`text-xs font-mono tabular-nums font-bold ${denoms[d.key] > 0 ? 'text-cyan-600 dark:text-cyan-400' : 'text-slate-500 dark:text-slate-400'}`}>
              {denoms[d.key]}
            </span>
            <button
              type="button"
              onClick={() => onUpdateDenom(d.key, -step)}
              disabled={denoms[d.key] <= 0}
              className="min-h-[30px] w-full rounded-lg bg-white dark:bg-[#131A26] erp-surface-sub text-[10px] font-medium text-slate-400 dark:text-slate-500 cursor-pointer disabled:opacity-30"
            >
              –{d.key === 'coins' ? '500' : '1'}
            </button>
            <span className="text-[9px] text-slate-400 dark:text-slate-500">{d.shortLabel}</span>
          </div>
        );
      })}
    </div>

    <div className="grid grid-cols-2 gap-2 text-xs">
      <div>
        <span className="text-slate-500 dark:text-slate-400">Total compté</span>
        <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">{formatFCFA(counted)}</div>
      </div>
      <div>
        <span className="text-slate-500 dark:text-slate-400">Théorique</span>
        <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">{formatFCFA(expected)}</div>
      </div>
    </div>

    <CashVarianceBanner countedFCFA={counted} expectedFCFA={expected} compact />

    <motion.button
      whileTap={BUTTON_TAP}
      type="button"
      onClick={onOpenClose}
      className="w-full min-h-[40px] rounded-xl border-2 border-cyan-500/30 bg-cyan-500/10 text-[10px] font-semibold text-cyan-600 dark:text-cyan-400 cursor-pointer"
    >
      Clôturer la caisse (Z)
    </motion.button>
  </motion.div>
);

export const MobileCloseDialog: React.FC<{
  counted: number;
  expected: number;
  busy: boolean;
  isOnline: boolean;
  onCancel: () => void;
  onConfirm: (e: React.FormEvent) => void;
}> = ({ counted, expected, busy, isOnline, onCancel, onConfirm }) => (
  <motion.div
    variants={MODAL_BACKDROP}
    initial="initial"
    animate="animate"
    exit="exit"
    className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 backdrop-blur-sm p-4"
  >
    <motion.form
      variants={MODAL_PANEL}
      initial="initial"
      animate="animate"
      exit="exit"
      onSubmit={onConfirm}
      className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] erp-modal p-5 space-y-4"
    >
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold text-slate-900 dark:text-white">Clôturer la caisse</h2>
        <button type="button" onClick={onCancel} className="text-slate-400 hover:text-white cursor-pointer">
          <X className="w-5 h-5" />
        </button>
      </div>
      <p className="text-xs text-slate-500 dark:text-slate-400">
        Total compté : <span className="font-mono font-semibold">{formatFCFA(counted)}</span> ·
        Théorique : <span className="font-mono font-semibold">{formatFCFA(expected)}</span>
      </p>
      <CashVarianceBanner countedFCFA={counted} expectedFCFA={expected} compact />
      <div className="flex justify-end gap-2 pt-2">
        <motion.button
          whileTap={BUTTON_TAP}
          type="button"
          onClick={onCancel}
          className="min-h-[40px] px-4 rounded-xl erp-surface-sub text-[11px] font-medium text-slate-600 dark:text-slate-300 cursor-pointer"
        >
          Annuler
        </motion.button>
        <motion.button
          whileTap={BUTTON_TAP}
          type="submit"
          disabled={busy || !isOnline}
          className={`min-h-[40px] px-4 rounded-xl text-[11px] font-semibold text-slate-950 disabled:opacity-45 cursor-pointer ${
            busy || !isOnline ? 'bg-slate-200 dark:bg-white/[0.05] text-slate-400 dark:text-slate-500' : 'bg-cyan-500 hover:bg-cyan-400 erp-cta-cyan'
          }`}
        >
          {busy ? 'Clôture...' : 'Confirmer clôture Z'}
        </motion.button>
      </div>
    </motion.form>
  </motion.div>
);
