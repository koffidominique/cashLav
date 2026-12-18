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
