import React from 'react';
import { motion } from 'framer-motion';
import { BUTTON_TAP } from '../../../lib/motion.ts';
import {
  EXPENSE_CATEGORY_LABELS,
  formatFCFA,
  type CashLedgerEntry,
  type ExpenseCategory,
  type WashTicket,
} from '../../../types/erp.ts';

export const MobileLedgerHistoryCard: React.FC<{ entries: CashLedgerEntry[] }> = ({ entries }) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    className="px-4 mt-3 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-3"
  >
    <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-white/[0.06] mb-2">
      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Écritures récentes</span>
    </div>
    <div className="space-y-2">
      {entries.slice(0, 8).map((entry) => (
        <div key={entry.id} className="px-3 py-2.5 flex items-center justify-between gap-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17]">
          <div className="min-w-0">
            <div className="text-xs font-medium text-slate-900 dark:text-white truncate">{entry.reason}</div>
            <div className="text-[9px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
              <span>{new Date(entry.createdAt).toLocaleString('fr-CI', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
              <span className="opacity-60">·</span>
              <span>{entry.operatorName}</span>
            </div>
          </div>
          <span className={`font-mono tabular-nums font-bold text-xs ${entry.direction === 'IN' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            {entry.direction === 'IN' ? '+' : '-'}{formatFCFA(entry.amountFCFA)}
          </span>
        </div>
      ))}
      {entries.length === 0 && (
        <div className="px-3 py-4 text-center text-[10px] text-slate-500 dark:text-slate-400">Aucune écriture pour le moment.</div>
      )}
    </div>
  </motion.div>
);
