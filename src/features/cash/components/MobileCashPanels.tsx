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

const FLOAT_PRESETS = [25000, 40000, 50000, 100000];
const EXPENSE_PRESETS = [1000, 2000, 5000, 10000];
const EXPENSE_CATEGORIES: ExpenseCategory[] = ['PRODUITS', 'CARBURANT_GROUPE', 'EAU_SODECI', 'AVANCE_LAVEUR', 'DIVERS'];

export const MobileOpenRegisterCard: React.FC<{
  floatInput: string;
  isOnline: boolean;
  onChangeFloat: (v: string) => void;
  onOpen: (e: React.FormEvent) => void;
}> = ({ floatInput, isOnline, onChangeFloat, onOpen }) => (
  <motion.form
    id="open-form"
    onSubmit={onOpen}
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    className="px-4 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-3 space-y-3"
  >
    <div>
      <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
        Fond de caisse initial (FCFA)
      </label>
      <input
        type="tel"
        value={floatInput}
        onChange={(e) => onChangeFloat(e.target.value.replace(/[^0-9]/g, ''))}
        placeholder="Ex: 25000"
        className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
      />
      <div className="mt-2 flex flex-wrap gap-1.5">
        {FLOAT_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => onChangeFloat(String(preset))}
            className="min-h-[30px] px-2.5 rounded-lg bg-slate-100 dark:bg-[#0B0F17] erp-surface-sub text-[10px] font-mono font-semibold text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            {formatFCFA(preset)}
          </button>
        ))}
      </div>
    </div>
    <motion.button
      whileTap={BUTTON_TAP}
      type="submit"
      disabled={!isOnline || !floatInput.trim()}
      className={`w-full min-h-[48px] rounded-xl text-[11px] font-semibold disabled:opacity-45 whitespace-nowrap cursor-pointer ${
        !isOnline || !floatInput.trim()
          ? 'bg-slate-200 dark:bg-white/[0.05] text-slate-400 dark:text-slate-500'
          : 'bg-cyan-500 hover:bg-cyan-400 erp-cta-cyan'
      }`}
    >
      Ouvrir la caisse
    </motion.button>
  </motion.form>
);

export const MobileReadyTicketsSection: React.FC<{
  tickets: WashTicket[];
  queuedTicketIds?: Set<string>;
  onOpenCheckout: (ticket: WashTicket) => void;
}> = ({ tickets, queuedTicketIds, onOpenCheckout }) => {
  if (tickets.length === 0) return null;
  return (
    <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-4 space-y-2">
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-100 dark:border-white/[0.06]">
        <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">À encaisser</span>
      </div>
      <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
        {tickets.map((ticket) => (
          <motion.div
            key={ticket.id}
            initial={{ opacity: 0, x: -8 }}
            animate={{ opacity: 1, x: 0 }}
            className="px-3 py-3 flex items-center justify-between gap-3"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 text-xs">
                <span className="font-mono font-semibold text-slate-900 dark:text-white">{ticket.licensePlate}</span>
                <span className="text-[9px] bg-emerald-500/15 text-emerald-500 px-1.5 py-0.5 rounded">Prêt</span>
              </div>
              <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">{ticket.packageName}</div>
            </div>
            <div className="text-right min-w-[72px]">
              <div className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">{formatFCFA(ticket.totalFCFA)}</div>
            </div>
            <motion.button
              whileTap={BUTTON_TAP}
              type="button"
              disabled={queuedTicketIds?.has(ticket.id)}
              onClick={() => onOpenCheckout(ticket)}
              className={`min-h-[36px] px-2.5 rounded-lg text-[10px] font-semibold whitespace-nowrap cursor-pointer disabled:opacity-50 ${
                queuedTicketIds?.has(ticket.id)
                  ? 'bg-amber-500/20 border border-amber-500/40 text-amber-600'
                  : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950'
              }`}
            >
              Encaisser
            </motion.button>
          </motion.div>
        ))}
      </div>
    </motion.div>
  );
};

export const MobileExpenseFormCard: React.FC<{
  expCategory: ExpenseCategory;
  expDesc: string;
  expAmount: number;
  isOnline: boolean;
  onCategoryChange: (c: ExpenseCategory) => void;
  onDescChange: (d: string) => void;
  onAmountChange: (a: number) => void;
  onSubmit: (e: React.FormEvent) => void;
}> = ({ expCategory, expDesc, expAmount, isOnline, onCategoryChange, onDescChange, onAmountChange, onSubmit }) => (
  <motion.div
    initial={{ opacity: 0, y: 8 }}
    animate={{ opacity: 1, y: 0 }}
    className="px-4 mt-3 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-3"
  >
    <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-white/[0.06] mb-2">
      <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">Nouvelle dépense</span>
    </div>
    <form onSubmit={onSubmit} className="space-y-2">
      <div>
        <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1">Catégorie</label>
        <select
          value={expCategory}
          onChange={(e) => onCategoryChange(e.target.value as ExpenseCategory)}
          className="w-full min-h-[36px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs text-slate-900 dark:text-white"
        >
          {EXPENSE_CATEGORIES.map((cat) => (
            <option key={cat} value={cat}>{EXPENSE_CATEGORY_LABELS[cat]}</option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1">Montant</label>
          <input
            type="number"
            value={expAmount}
            onChange={(e) => onAmountChange(Math.max(0, Number(e.target.value) || 0))}
            className="w-full min-h-[36px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
          />
        </div>
        <div>
          <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1">Libellé</label>
          <input
            type="text"
            value={expDesc}
            onChange={(e) => onDescChange(e.target.value)}
            className="w-full min-h-[36px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs text-slate-900 dark:text-white"
          />
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {EXPENSE_PRESETS.map((amt) => (
          <button
            key={amt}
            type="button"
            onClick={() => onAmountChange(amt)}
            className="min-h-[28px] px-2 rounded-lg bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-[10px] font-mono text-slate-700 dark:text-slate-300 cursor-pointer"
          >
            {formatFCFA(amt)}
          </button>
        ))}
      </div>
      <motion.button
        whileTap={BUTTON_TAP}
        type="submit"
        disabled={!isOnline || !expDesc.trim() || expAmount <= 0}
        className={`w-full min-h-[36px] rounded-xl text-[10px] font-semibold disabled:opacity-45 cursor-pointer ${
          !isOnline || !expDesc.trim() || expAmount <= 0
            ? 'bg-slate-100 dark:bg-white/[0.05] text-slate-400 dark:text-slate-500'
            : 'bg-cyan-500 hover:bg-cyan-400 text-slate-950 erp-cta-cyan'
        }`}
      >
        Enregistrer
      </motion.button>
    </form>
  </motion.div>
);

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
