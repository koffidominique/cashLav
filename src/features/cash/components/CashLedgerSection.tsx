import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Banknote, Printer, RotateCcw, ShieldAlert } from 'lucide-react';
import { ENTRY_TYPE_LABELS } from '../../../components/cashRegisterContract.ts';
import { BUTTON_HOVER, BUTTON_TAP } from '../../../lib/motion.ts';
import { buildWashReceiptData, type ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import {
  formatFCFA,
  type CashLedgerEntry,
  type CashSession,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../../../types/erp.ts';

interface CashLedgerSectionProps {
  workspace: WorkspaceSnapshot;
  openSession: CashSession | undefined;
  readyTickets: WashTicket[];
  queuedTicketIds?: Set<string>;
  canAuthorizeRefund: boolean;
  refundedByParent: Record<string, number>;
  refundTarget: CashLedgerEntry | null;
  refundAmount: number;
  refundReason: string;
  isOnline: boolean;
  busy: boolean;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
  onStartRefund: (entry: CashLedgerEntry, remaining: number) => void;
  onCancelRefund: () => void;
  onRefundAmountChange: (amount: number) => void;
  onRefundReasonChange: (reason: string) => void;
  onRefundSubmit: (e: React.FormEvent) => void;
}

export const CashLedgerSection: React.FC<CashLedgerSectionProps> = ({
  workspace, openSession, readyTickets, queuedTicketIds, canAuthorizeRefund,
  refundedByParent, refundTarget, refundAmount, refundReason, isOnline, busy,
  onOpenCheckout, onOpenReceipt, onStartRefund, onCancelRefund,
  onRefundAmountChange, onRefundReasonChange, onRefundSubmit,
}) => (
  <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-6">
    <div>
      <h3 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
        Tickets à encaisser ({readyTickets.length})
      </h3>
      <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
        Encaissement espèces avec calcul automatique de la monnaie CFA et clé d’idempotence
      </p>

      {readyTickets.length === 0 ? (
        <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
          Aucun ticket en attente d’encaissement sur cette station.
        </div>
      ) : (
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {readyTickets.map((t) => (
            <div key={t.id} className="py-3 flex items-center justify-between gap-3">
              <div>
                <div className="font-mono text-sm font-bold text-slate-900 dark:text-white">
                  {t.licensePlate} · {t.ticketNumber}
                </div>
                <div className="text-xs text-slate-500 dark:text-slate-400">
                  {t.vehicleModel} · {t.packageName}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span className="font-mono text-sm font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatFCFA(t.totalFCFA)}
                </span>
                <motion.button
                  whileHover={BUTTON_HOVER}
                  whileTap={BUTTON_TAP}
                  type="button"
                  disabled={queuedTicketIds?.has(t.id)}
                  onClick={() => onOpenCheckout(t)}
                  className={`min-h-[42px] px-3.5 rounded-xl disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${
                    queuedTicketIds?.has(t.id)
                      ? 'bg-amber-500/20 border border-amber-500/40 text-amber-600 dark:text-amber-300'
                      : !isOnline
                        ? 'bg-amber-500 hover:bg-amber-400 text-slate-950'
                        : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 erp-cta-emerald'
                  }`}
                >
                  <Banknote className="w-4 h-4" />
                  <span>
                    {queuedTicketIds?.has(t.id)
                      ? 'En file sync'
                      : !isOnline
                        ? 'Encaisser (File)'
                        : 'Encaisser'}
                  </span>
                </motion.button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>

    <AnimatePresence>
      {refundTarget && (
        <motion.form
          initial={{ opacity: 0, y: -10, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.98 }}
          onSubmit={onRefundSubmit}
          className="rounded-xl bg-amber-500/10 border border-amber-500/35 shadow-[0_12px_28px_-10px_rgba(245,158,11,0.35)] p-4 space-y-3"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-300">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              <span>Écriture compensatoire sur {refundTarget.reason}</span>
            </div>
            <button type="button" onClick={onCancelRefund} className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
              Annuler
            </button>
          </div>
          <p className="text-[11px] text-slate-600 dark:text-slate-300">
            L’encaissement initial reste figé dans le grand livre. Une ligne négative (REFUND_OUT) sera créée.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="number" min={100} max={refundTarget.amountFCFA - (refundedByParent[refundTarget.id] || 0)} step={100}
              value={refundAmount} onChange={(e) => onRefundAmountChange(Math.max(0, Math.round(Number(e.target.value))))}
              className="min-h-[42px] rounded-xl bg-white dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono tabular-nums text-slate-900 dark:text-white" required
            />
            <input
              type="text" value={refundReason} onChange={(e) => onRefundReasonChange(e.target.value)}
              placeholder="Motif obligatoire (ex: Erreur tarifaire)"
              className="sm:col-span-2 min-h-[42px] rounded-xl bg-white dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white" required
            />
          </div>
          <div className="flex justify-end">
            <motion.button
              whileHover={BUTTON_HOVER} whileTap={BUTTON_TAP} type="submit" disabled={busy || !isOnline || !openSession}
              className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 text-xs font-semibold cursor-pointer"
            >
              Valider remboursement compensatoire
            </motion.button>
          </div>
        </motion.form>
      )}
    </AnimatePresence>

    <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08]">
      <div className="mb-3">
        <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
          Grand livre irréversible ({workspace.cashLedger.length})
        </h4>
        <p className="text-[11px] text-slate-500 dark:text-slate-400">
          Journal immuable (append-only) : aucune écriture supprimable ou modifiable
        </p>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/[0.06] text-slate-500 dark:text-slate-400">
              <th className="py-2 pr-3 font-medium">Heure</th>
              <th className="py-2 pr-3 font-medium">Type</th>
              <th className="py-2 pr-3 font-medium">Libellé & Opérateur</th>
              <th className="py-2 pr-3 text-right font-medium">Montant</th>
              <th className="py-2 text-right font-medium">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {workspace.cashLedger.slice(0, 25).map((entry) => {
              const alreadyRefunded = refundedByParent[entry.id] || 0;
              const refundableRemaining = entry.amountFCFA - alreadyRefunded;
              const canRefundThis = entry.entryType === 'PAYMENT_IN' && refundableRemaining > 0 && canAuthorizeRefund && Boolean(openSession);
              const linkedTicket = entry.ticketId ? workspace.tickets.find((t) => t.id === entry.ticketId) : undefined;
              const typeColor = entry.entryType === 'PAYMENT_IN'
                ? 'text-emerald-500'
                : entry.entryType === 'REFUND_OUT' ? 'text-amber-500' : entry.entryType === 'EXPENSE_OUT' ? 'text-rose-500' : 'text-cyan-500';

              return (
                <tr key={entry.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                  <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {new Date(entry.createdAt).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                  </td>
                  <td className="py-2.5 pr-3 whitespace-nowrap">
                    <span className={`text-[11px] font-medium ${typeColor}`}>{ENTRY_TYPE_LABELS[entry.entryType]}</span>
                  </td>
                  <td className="py-2.5 pr-3">
                    <div className="text-slate-800 dark:text-slate-200">{entry.reason}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {entry.operatorName}{alreadyRefunded > 0 ? ` · Remboursé ${formatFCFA(alreadyRefunded)}` : ''}
                    </div>
                  </td>
                  <td className={`py-2.5 pr-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${entry.direction === 'IN' ? 'text-emerald-500' : 'text-rose-500'}`}>
                    {entry.direction === 'IN' ? '+' : '-'}{formatFCFA(entry.amountFCFA)}
                  </td>
                  <td className="py-2.5 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      {linkedTicket && entry.entryType === 'PAYMENT_IN' && (
                        <motion.button
                          whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} type="button"
                          onClick={() => onOpenReceipt(buildWashReceiptData(linkedTicket, workspace, entry))}
                          title="Imprimer / Exporter reçu client"
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-cyan-500/35 text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 cursor-pointer"
                        >
                          <Printer className="w-3 h-3" /><span>Reçu</span>
                        </motion.button>
                      )}
                      {canRefundThis ? (
                        <motion.button
                          whileHover={{ scale: 1.05 }} whileTap={{ scale: 0.95 }} type="button" disabled={!isOnline}
                          onClick={() => onStartRefund(entry, refundableRemaining)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-500/35 text-[11px] font-medium text-amber-500 hover:bg-amber-500/10 disabled:opacity-45 cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" /><span>Rembourser</span>
                        </motion.button>
                      ) : !linkedTicket ? <span className="text-[11px] text-slate-400">—</span> : null}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  </section>
);
