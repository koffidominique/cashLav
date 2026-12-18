import React from 'react';
import { motion } from 'framer-motion';
import { CARD_HOVER_LIFT, STAGGER_CONTAINER, STAGGER_ITEM } from '../../../lib/motion.ts';
import { formatFCFA, type CashClosuresHistoryResponse } from '../../../types/erp.ts';

interface CashClosuresKpiStripProps {
  totals: CashClosuresHistoryResponse['totals'];
}

export const CashClosuresKpiStrip: React.FC<CashClosuresKpiStripProps> = ({ totals }) => {
  return (
    <motion.div
      variants={STAGGER_CONTAINER}
      initial="hidden"
      animate="visible"
      className="grid grid-cols-2 lg:grid-cols-5 gap-3.5"
    >
      <motion.div variants={STAGGER_ITEM} whileHover={CARD_HOVER_LIFT} className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4">
        <div className="text-xs text-slate-500 dark:text-slate-400">Sessions listées</div>
        <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
          {totals.sessionsCount}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-500">
          dont {totals.closedCount} clôturée{totals.closedCount > 1 ? 's' : ''} Z
        </div>
      </motion.div>

      <motion.div variants={STAGGER_ITEM} whileHover={CARD_HOVER_LIFT} className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4">
        <div className="text-xs text-slate-500 dark:text-slate-400">Total entrées espèces</div>
        <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-emerald-500">
          +{formatFCFA(totals.totalCashInFCFA)}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-500">
          Fonds init. {formatFCFA(totals.openingFloatFCFA)}
        </div>
      </motion.div>

      <motion.div variants={STAGGER_ITEM} whileHover={CARD_HOVER_LIFT} className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4">
        <div className="text-xs text-slate-500 dark:text-slate-400">Sorties & remboursements</div>
        <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-rose-500">
          -{formatFCFA(totals.totalCashOutFCFA + totals.totalRefundsFCFA)}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-500">
          Remb. {formatFCFA(totals.totalRefundsFCFA)}
        </div>
      </motion.div>

      <motion.div variants={STAGGER_ITEM} whileHover={CARD_HOVER_LIFT} className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4">
        <div className="text-xs text-slate-500 dark:text-slate-400">Compté physique cumulé</div>
        <div className="mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400">
          {formatFCFA(totals.countedCashFCFA)}
        </div>
        <div className="text-[11px] font-mono tabular-nums text-slate-500">
          Théorique {formatFCFA(totals.expectedCashFCFA)}
        </div>
      </motion.div>

      <motion.div
        variants={STAGGER_ITEM}
        whileHover={CARD_HOVER_LIFT}
        className="col-span-2 lg:col-span-1 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4"
      >
        <div className="text-xs text-slate-500 dark:text-slate-400">Écart cumulé caisse</div>
        <div
          className={`mt-1.5 text-lg sm:text-xl font-bold font-mono tabular-nums ${
            totals.varianceFCFA === 0
              ? 'text-emerald-500'
              : totals.varianceFCFA < 0
                ? 'text-rose-500'
                : 'text-amber-500'
          }`}
        >
          {totals.varianceFCFA > 0 ? '+' : ''}
          {formatFCFA(totals.varianceFCFA)}
        </div>
        <div className="text-[11px] text-slate-500">
          {totals.varianceFCFA === 0 ? 'Équilibre parfait' : 'À contrôler'}
        </div>
      </motion.div>
    </motion.div>
  );
};
