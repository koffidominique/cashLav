import React from 'react';
import { motion } from 'framer-motion';
import { AlertTriangle, ChevronDown, ChevronUp, Printer } from 'lucide-react';
import { BUTTON_TAP, EASE_OUT_EXPO, SPRING_SNAPPY } from '../../../lib/motion.ts';
import { buildClosureReceiptData, type ReceiptDocumentData } from '../../../lib/receiptExport.ts';
import {
  formatFCFA,
  type CashClosureHistoryItem,
  type CashLedgerEntry,
  type WorkspaceSnapshot,
} from '../../../types/erp.ts';

const ENTRY_TYPE_LABELS: Record<CashLedgerEntry['entryType'], string> = {
  OPENING_FLOAT: 'Fond initial',
  PAYMENT_IN: 'Encaissement',
  EXPENSE_OUT: 'Sortie / Dépense',
  REFUND_OUT: 'Remboursement',
  COMPENSATION_ADJUSTMENT: 'Ajustement',
};

interface CashClosuresTableProps {
  loading: boolean;
  items: CashClosureHistoryItem[];
  workspace: WorkspaceSnapshot;
  expandedSessionId: string | null;
  onToggleExpand: (sessionId: string) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
}

export const CashClosuresTable: React.FC<CashClosuresTableProps> = ({
  loading,
  items,
  workspace,
  expandedSessionId,
  onToggleExpand,
  onOpenReceipt,
}) => {
  return (
    <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6">
      {loading ? (
        <div className="space-y-2.5">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-white/[0.04] animate-pulse" />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="py-10 text-center space-y-2">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            Aucune clôture de caisse trouvée sur cette plage de dates.
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Élargissez la recherche par date ou sélectionnez « Tout l’historique ».
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                <th className="py-2.5 pr-3 font-medium">Date & Horaires</th>
                <th className="py-2.5 pr-3 font-medium">Station</th>
                <th className="py-2.5 pr-3 font-medium">Responsable</th>
                <th className="py-2.5 pr-3 text-right font-medium">Entrées</th>
                <th className="py-2.5 pr-3 text-right font-medium">Sorties</th>
                <th className="py-2.5 pr-3 text-right font-medium">Théorique</th>
                <th className="py-2.5 pr-3 text-right font-medium">Compté</th>
                <th className="py-2.5 pr-3 text-right font-medium">Écart</th>
                <th className="py-2.5 text-right font-medium">Audit & Export</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {items.map((item) => {
                const s = item.session;
                const isExpanded = expandedSessionId === s.id;
                const variance = s.varianceFCFA ?? 0;
                const outTotal = s.totalCashOutFCFA + s.totalRefundsFCFA;
                const refDate = s.closedAt ?? s.openedAt;
                return (
                  <React.Fragment key={s.id}>
                    <tr className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                      <td className="py-3 pr-3 whitespace-nowrap">
                        <div className="font-mono font-semibold text-slate-900 dark:text-white">
                          {new Date(refDate).toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' })}
                        </div>
                        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                          {new Date(s.openedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          {' → '}
                          {s.closedAt ? new Date(s.closedAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : 'En cours'}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-slate-900 dark:text-white">{item.stationName}</div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {item.stationCode} · {item.paidTicketsCount} lavage{item.paidTicketsCount > 1 ? 's' : ''}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="text-slate-800 dark:text-slate-200">{s.closedBy ?? s.openedBy}</div>
                        <div className={`text-[11px] font-medium ${s.status === 'CLOTUREE' ? 'text-emerald-500' : 'text-cyan-500'}`}>
                          {s.status === 'CLOTUREE' ? 'Clôture Z validée' : 'Session ouverte'}
                        </div>
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-emerald-500 whitespace-nowrap">
                        +{formatFCFA(s.totalCashInFCFA)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-rose-500 whitespace-nowrap">
                        -{formatFCFA(outTotal)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                        {formatFCFA(s.expectedCashFCFA)}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {typeof s.countedCashFCFA === 'number' ? formatFCFA(s.countedCashFCFA) : '—'}
                      </td>
                      <td
                        className={`py-3 pr-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${
                          s.status !== 'CLOTUREE'
                            ? 'text-slate-400'
                            : variance === 0
                              ? 'text-emerald-500'
                              : variance < 0
                                ? 'text-rose-500'
                                : 'text-amber-500'
                        }`}
                      >
                        {s.status === 'CLOTUREE' ? (
                          <span className="inline-flex items-center gap-1">
                            {variance !== 0 && <AlertTriangle className="w-3 h-3" />}
                            <span>{variance > 0 ? '+' : ''}{formatFCFA(variance)}</span>
                          </span>
                        ) : '—'}
                      </td>
                      <td className="py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <motion.button
                            whileTap={BUTTON_TAP}
                            type="button"
                            onClick={() => onToggleExpand(s.id)}
                            className="min-h-[32px] px-2.5 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>Détails ({item.entriesCount})</span>
                            {isExpanded ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
                          </motion.button>
                          <motion.button
                            whileTap={BUTTON_TAP}
                            type="button"
                            onClick={() => onOpenReceipt(buildClosureReceiptData(s, workspace))}
                            title="Imprimer / Exporter Ticket Z"
                            className="min-h-[32px] px-2.5 rounded-lg border border-cyan-500/35 text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Ticket Z</span>
                          </motion.button>
                        </div>
                      </td>
                    </tr>
                    {isExpanded && (
                      <tr>
                        <td colSpan={9} className="bg-slate-50/75 dark:bg-[#0B0F17]/75 px-4 py-4">
                          <motion.div
                            initial={{ opacity: 0, y: -6 }}
                            animate={{ opacity: 1, y: 0, transition: { duration: 0.2, ease: EASE_OUT_EXPO } }}
                            transition={SPRING_SNAPPY}
                            className="grid grid-cols-1 lg:grid-cols-12 gap-4"
                          >
                            <div className="lg:col-span-4 space-y-2">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                Billetage CFA déclaré à la clôture
                              </div>
                              {s.denominations ? (
                                <div className="divide-y divide-slate-200/70 dark:divide-white/[0.06] text-[11px] font-mono tabular-nums">
                                  {[
                                    { label: 'Billets 10 000 F', qty: s.denominations.b10000, unit: 10000 },
                                    { label: 'Billets 5 000 F', qty: s.denominations.b5000, unit: 5000 },
                                    { label: 'Billets 2 000 F', qty: s.denominations.b2000, unit: 2000 },
                                    { label: 'Billets 1 000 F', qty: s.denominations.b1000, unit: 1000 },
                                    { label: 'Billets 500 F', qty: s.denominations.b500, unit: 500 },
                                  ].map((d) => (
                                    <div key={d.label} className="py-1.5 flex items-center justify-between">
                                      <span className="text-slate-600 dark:text-slate-300">{d.label} × {d.qty}</span>
                                      <span className="font-semibold text-slate-900 dark:text-white">{formatFCFA(d.qty * d.unit)}</span>
                                    </div>
                                  ))}
                                  <div className="py-1.5 flex items-center justify-between">
                                    <span className="text-slate-600 dark:text-slate-300">Pièces diverses</span>
                                    <span className="font-semibold text-slate-900 dark:text-white">{formatFCFA(s.denominations.coins)}</span>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-[11px] text-slate-500">Session ouverte : billetage non encore saisi.</p>
                              )}
                            </div>
                            <div className="lg:col-span-8 space-y-2">
                              <div className="text-xs font-semibold text-slate-900 dark:text-white">
                                Écritures du grand livre de cette session ({item.entries.length})
                              </div>
                              <div className="max-h-52 overflow-y-auto divide-y divide-slate-200/70 dark:divide-white/[0.06] text-[11px]">
                                {item.entries.map((entry) => (
                                  <div key={entry.id} className="py-1.5 flex items-center justify-between gap-3">
                                    <div className="min-w-0">
                                      <span
                                        className={`font-medium mr-2 ${
                                          entry.entryType === 'PAYMENT_IN'
                                            ? 'text-emerald-500'
                                            : entry.entryType === 'REFUND_OUT'
                                              ? 'text-amber-500'
                                              : entry.entryType === 'EXPENSE_OUT'
                                                ? 'text-rose-500'
                                                : 'text-cyan-500'
                                        }`}
                                      >
                                        {ENTRY_TYPE_LABELS[entry.entryType]}
                                      </span>
                                      <span className="text-slate-800 dark:text-slate-200">{entry.reason}</span>
                                      <span className="text-slate-400 ml-2 font-mono">
                                        · {new Date(entry.createdAt).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                                      </span>
                                    </div>
                                    <span className={`font-mono tabular-nums font-semibold shrink-0 ${entry.direction === 'IN' ? 'text-emerald-500' : 'text-rose-500'}`}>
                                      {entry.direction === 'IN' ? '+' : '-'}{formatFCFA(entry.amountFCFA)}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          </motion.div>
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
