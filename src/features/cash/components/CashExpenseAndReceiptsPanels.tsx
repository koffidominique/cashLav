import React from 'react';
import { motion } from 'framer-motion';
import { FileDown, MinusCircle, Printer, Search } from 'lucide-react';
import { EXPENSE_CATEGORIES } from '../../../components/cashRegisterContract.ts';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import {
  buildClosureReceiptData,
  buildWashReceiptData,
  exportReceiptToPDFAsync,
  type ReceiptDocumentData,
} from '../../../lib/receiptExport.ts';
import {
  EXPENSE_CATEGORY_LABELS,
  formatFCFA,
  type CashSession,
  type ExpenseCategory,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../../../types/erp.ts';

const QUICK_EXPENSE_AMOUNTS = [1000, 2000, 5000, 10000];

export const CashExpenseSidebar: React.FC<{
  workspace: WorkspaceSnapshot;
  openSession: CashSession | undefined;
  archivedCount: number;
  expCategory: ExpenseCategory;
  expDesc: string;
  expAmount: number;
  expWasherId: string;
  isOnline: boolean;
  busy: boolean;
  onCategoryChange: (c: ExpenseCategory) => void;
  onDescChange: (d: string) => void;
  onAmountChange: (a: number) => void;
  onWasherChange: (id: string) => void;
  onSubmit: (e: React.FormEvent) => void;
  onShowHistory: () => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
}> = ({
  workspace, openSession, archivedCount, expCategory, expDesc, expAmount, expWasherId,
  isOnline, busy, onCategoryChange, onDescChange, onAmountChange, onWasherChange,
  onSubmit, onShowHistory, onOpenReceipt,
}) => (
  <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
    <div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-white">Sortie de caisse / Dépense espèces</h3>
      <p className="text-xs text-slate-500 dark:text-slate-400">Carburant groupe, produits, avances laveurs, SODECI</p>
    </div>

    <form onSubmit={onSubmit} className="space-y-3">
      <select
        value={expCategory}
        onChange={(e) => onCategoryChange(e.target.value as ExpenseCategory)}
        className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
      >
        {EXPENSE_CATEGORIES.map((cat) => (
          <option key={cat} value={cat}>{EXPENSE_CATEGORY_LABELS[cat]}</option>
        ))}
      </select>

      {expCategory === 'AVANCE_LAVEUR' && (
        <select
          value={expWasherId}
          onChange={(e) => onWasherChange(e.target.value)}
          className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
        >
          {workspace.washers.map((w) => (
            <option key={w.id} value={w.id}>{w.fullName}</option>
          ))}
        </select>
      )}

      <input
        type="text" value={expDesc} onChange={(e) => onDescChange(e.target.value)}
        placeholder="Libellé (ex: Bidon savon 20L, Gasoil...)"
        className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-xs text-slate-900 dark:text-white" required
      />

      <div className="flex flex-wrap gap-1.5">
        {QUICK_EXPENSE_AMOUNTS.map((amt) => (
          <button
            key={amt} type="button" onClick={() => onAmountChange(amt)}
            className={`min-h-[28px] px-2.5 rounded-lg text-[11px] font-mono border cursor-pointer ${
              expAmount === amt
                ? 'bg-rose-500/15 border-rose-500/40 text-rose-500 font-semibold'
                : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-600 dark:text-slate-300'
            }`}
          >
            {formatFCFA(amt)}
          </button>
        ))}
      </div>

      <div className="flex gap-2">
        <input
          type="number" min={100} step={100} value={expAmount}
          onChange={(e) => onAmountChange(Math.max(0, Math.round(Number(e.target.value))))}
          className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white" required
        />
        <motion.button
          whileHover={BUTTON_HOVER} whileTap={BUTTON_TAP} type="submit" disabled={!openSession || busy || !isOnline}
          className="min-h-[44px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 disabled:opacity-45 text-rose-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <MinusCircle className="w-4 h-4" /><span>Décaisser</span>
        </motion.button>
      </div>
    </form>

    <div className="pt-4 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">Historique des clôtures Z ({archivedCount})</h4>
        <button type="button" onClick={onShowHistory} className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer whitespace-nowrap">
          Tout voir & exporter →
        </button>
      </div>
      {archivedCount === 0 ? (
        <p className="text-xs text-slate-500 dark:text-slate-400">Aucune clôture Z archivée sur cette station.</p>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
          {workspace.cashSessions.filter((s) => s.status === 'CLOTUREE').slice(0, 5).map((s) => (
            <div key={s.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
              <div>
                <div className="text-slate-800 dark:text-slate-200 font-medium">
                  Clôture {s.closedAt ? new Date(s.closedAt).toLocaleDateString('fr-FR') : ''}
                </div>
                <div className="text-[11px] text-slate-500 font-mono">
                  Théorique {formatFCFA(s.expectedCashFCFA)} · Compté {formatFCFA(s.countedCashFCFA ?? 0)}
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <span className={`font-mono tabular-nums font-semibold ${(s.varianceFCFA ?? 0) === 0 ? 'text-emerald-500' : 'text-amber-500'}`}>
                  Écart {formatFCFA(s.varianceFCFA ?? 0)}
                </span>
                <button
                  type="button" onClick={() => onOpenReceipt(buildClosureReceiptData(s, workspace))}
                  title="Imprimer / Exporter Ticket Z"
                  className="p-1.5 rounded-lg erp-surface-sub text-slate-500 hover:text-cyan-500 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  </section>
);

export const CashPaidReceiptsTable: React.FC<{
  workspace: WorkspaceSnapshot;
  paidTickets: WashTicket[];
  receiptQuery: string;
  onQueryChange: (q: string) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
}> = ({ workspace, paidTickets, receiptQuery, onQueryChange, onOpenReceipt }) => (
  <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6">
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
      <div>
        <h3 className="text-base font-semibold text-slate-900 dark:text-white">
          Reçus de lavage & Tickets clients ({paidTickets.length})
        </h3>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          Réimpression thermique 80mm / 58mm ou export PDF client A4 à la demande
        </p>
      </div>
      <div className="relative w-full sm:w-72">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search" value={receiptQuery} onChange={(e) => onQueryChange(e.target.value)}
          placeholder="Ticket, plaque ou client..."
          className="w-full min-h-[42px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub pl-10 pr-3.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-cyan-500"
        />
      </div>
    </div>

    {paidTickets.length === 0 ? (
      <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
        Aucun reçu client encaissé correspondant à cette recherche.
      </div>
    ) : (
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
              <th className="py-2.5 pr-3 font-medium">Ticket</th>
              <th className="py-2.5 pr-3 font-medium">Client & Véhicule</th>
              <th className="py-2.5 pr-3 font-medium">Prestation</th>
              <th className="py-2.5 pr-3 text-right font-medium">Payé espèces</th>
              <th className="py-2.5 text-right font-medium">Export / Impression</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {paidTickets.slice(0, 12).map((t) => {
              const receiptDoc = buildWashReceiptData(t, workspace);
              return (
                <tr key={t.id} className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                  <td className="py-3 pr-3 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    <div>{t.ticketNumber}</div>
                    <div className="text-[11px] font-normal text-slate-500">
                      {t.paidAt ? new Date(t.paidAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—'}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-slate-900 dark:text-white">{t.clientName}</div>
                    <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">{t.licensePlate} · {t.vehicleModel}</div>
                  </td>
                  <td className="py-3 pr-3 text-slate-600 dark:text-slate-300">{t.packageName}</td>
                  <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-emerald-500 whitespace-nowrap">{formatFCFA(t.totalFCFA)}</td>
                  <td className="py-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <motion.button
                        whileHover={{ scale: 1.04 }} whileTap={BUTTON_TAP} type="button" onClick={() => onOpenReceipt(receiptDoc)}
                        className="min-h-[34px] px-2.5 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Printer className="w-3.5 h-3.5 text-cyan-500" /><span>Thermique / Aperçu</span>
                      </motion.button>
                      <motion.button
                        whileHover={{ scale: 1.04 }} whileTap={BUTTON_TAP} type="button" onClick={() => void exportReceiptToPDFAsync(receiptDoc, 'a4-pdf')}
                        className="min-h-[34px] px-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
                      >
                        <FileDown className="w-3.5 h-3.5" /><span>PDF A4</span>
                      </motion.button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    )}
  </section>
);
