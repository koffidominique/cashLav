import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Banknote, Database, RotateCcw, WifiOff, X } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey } from '../lib/api.ts';
import { isNetworkError } from '../lib/offlineCashQueue.ts';
import type { ReceiptDocumentData } from '../lib/receiptExport.ts';
import { BUTTON_HOVER, BUTTON_TAP, MODAL_BACKDROP, MODAL_PANEL } from '../lib/motion.ts';
import {
  PaidCheckoutSuccessView,
  QueuedCheckoutSuccessView,
} from '../features/cash/components/CheckoutSuccessViews.tsx';
import { CFA_BILLS, CFA_QUICK_DELTAS } from '../features/cash/utils/cashCalculations.ts';
import {
  formatFCFA,
  VEHICLE_CATEGORY_LABELS,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface CashCheckoutModalProps {
  ticket: WashTicket;
  workspace: WorkspaceSnapshot;
  stationName: string;
  commune: string;
  cashSessionOpen: boolean;
  isQueuedOffline?: boolean;
  onClose: () => void;
  onOpenReceiptPreview: (receipt: ReceiptDocumentData) => void;
  onConfirmCash: (ticketId: string, cashReceivedFCFA: number, idempotencyKey: string) => Promise<void>;
  onQueueOfflineCash: (ticket: WashTicket, cashReceivedFCFA: number, idempotencyKey: string) => Promise<void>;
}

export const CashCheckoutModal: React.FC<CashCheckoutModalProps> = ({
  ticket,
  workspace,
  stationName,
  commune,
  cashSessionOpen,
  isQueuedOffline = false,
  onClose,
  onOpenReceiptPreview,
  onConfirmCash,
  onQueueOfflineCash,
}) => {
  const isOnline = useOnlineStatus();
  const idempotencyKey = useMemo(() => generateIdempotencyKey(`pay-${ticket.id}`), [ticket.id]);
  const [cashInput, setCashInput] = useState<number>(ticket.totalFCFA);
  const [submitting, setSubmitting] = useState(false);
  const [paidDone, setPaidDone] = useState(false);
  const [queuedDone, setQueuedDone] = useState(false);
  const [networkFallbackReady, setNetworkFallbackReady] = useState(false);
  const [error, setError] = useState('');

  const changeDue = Math.max(0, cashInput - ticket.totalFCFA);
  const missingAmount = Math.max(0, ticket.totalFCFA - cashInput);
  const isSufficient = cashInput >= ticket.totalFCFA;

  const handleQueueOffline = async () => {
    if (isQueuedOffline) { setError('Ce ticket est déjà enregistré dans la file locale IndexedDB.'); return; }
    if (!cashSessionOpen) { setError('Veuillez avoir une caisse ouverte sur cette station avant de mettre en file.'); return; }
    if (!isSufficient) { setError('Le montant reçu est inférieur au total dû.'); return; }
    setError('');
    setSubmitting(true);
    try {
      await onQueueOfflineCash(ticket, cashInput, idempotencyKey);
      setQueuedDone(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur enregistrement IndexedDB');
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirm = async () => {
    if (!isOnline) { await handleQueueOffline(); return; }
    if (isQueuedOffline) { setError('Ticket déjà en file locale IndexedDB : synchronisez la file plutôt que de ré-encaisser.'); return; }
    if (!cashSessionOpen) { setError('Veuillez ouvrir la caisse espèces sur cette station avant d’encaisser.'); return; }
    if (!isSufficient) { setError('Le montant reçu est inférieur au total dû.'); return; }
    setError('');
    setSubmitting(true);
    try {
      await onConfirmCash(ticket.id, cashInput, idempotencyKey);
      setPaidDone(true);
    } catch (err) {
      if (isNetworkError(err)) {
        setNetworkFallbackReady(true);
        setError('Connexion serveur perdue pendant la validation. Vous pouvez enregistrer cet encaissement dans la file locale IndexedDB.');
      } else {
        setError(err instanceof Error ? err.message : 'Erreur encaissement espèces');
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.div
      variants={MODAL_BACKDROP}
      initial="initial"
      animate="animate"
      exit="exit"
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-sm sm:p-4"
    >
      <motion.div
        variants={MODAL_PANEL}
        initial="initial"
        animate="animate"
        exit="exit"
        className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white dark:bg-[#131A26] erp-modal overflow-hidden"
      >
        <div className="sm:hidden w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mt-3" />

        <div className="flex items-center justify-between px-5 sm:px-6 py-4 border-b border-slate-100 dark:border-white/[0.08]">
          <div className="flex items-center gap-2.5">
            {queuedDone ? <Database className="w-5 h-5 text-amber-500" /> : <Banknote className="w-5 h-5 text-emerald-500" />}
            <div>
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                {paidDone ? 'Reçu espèces validé (Grand livre)' : queuedDone ? 'Mis en file hors-ligne (IndexedDB)' : 'Encaissement espèces'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 font-mono">
                {ticket.ticketNumber} · {ticket.licensePlate}
              </p>
            </div>
          </div>
          <motion.button
            whileTap={{ scale: 0.92 }}
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </motion.button>
        </div>

        <div className="p-5 sm:p-6 space-y-5">
          {!isOnline && !paidDone && !queuedDone && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 text-xs text-amber-600 dark:text-amber-400 font-medium flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Mode hors-ligne : cet encaissement sera stocké en IndexedDB et synchronisé automatiquement dès le retour réseau.</span>
            </div>
          )}
          {isQueuedOffline && !paidDone && !queuedDone && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 text-xs text-amber-600 dark:text-amber-400 font-medium">
              Ce ticket est déjà présent dans la file locale IndexedDB. Ouvrez l’indicateur de file pour suivre sa synchronisation.
            </div>
          )}
          {error && (
            <div className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs text-rose-500 font-medium">{error}</div>
          )}

          {queuedDone ? (
            <QueuedCheckoutSuccessView
              ticket={ticket} workspace={workspace} stationName={stationName} commune={commune}
              cashInput={cashInput} changeDue={changeDue} onClose={onClose} onOpenReceiptPreview={onOpenReceiptPreview}
            />
          ) : paidDone ? (
            <PaidCheckoutSuccessView
              ticket={ticket} workspace={workspace} stationName={stationName} commune={commune}
              cashInput={cashInput} changeDue={changeDue} onClose={onClose} onOpenReceiptPreview={onOpenReceiptPreview}
            />
          ) : (
            <>
              <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 space-y-2">
                <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                  <span>{ticket.vehicleModel} · {VEHICLE_CATEGORY_LABELS[ticket.category]}</span>
                  <span>{ticket.clientName}</span>
                </div>
                <div className="flex items-center justify-between text-sm">
                  <span className="text-slate-700 dark:text-slate-200">{ticket.packageName}</span>
                  <span className="font-mono tabular-nums text-slate-900 dark:text-white">{formatFCFA(ticket.basePriceFCFA)}</span>
                </div>
                {ticket.optionsPriceFCFA > 0 && (
                  <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
                    <span>Options ({ticket.extraOptions.join(', ')})</span>
                    <span className="font-mono tabular-nums">+{formatFCFA(ticket.optionsPriceFCFA)}</span>
                  </div>
                )}
                {ticket.discountFCFA > 0 && (
                  <div className="flex items-center justify-between text-xs text-emerald-500">
                    <span>Fidélité (10e lavage offert)</span>
                    <span className="font-mono tabular-nums">-{formatFCFA(ticket.discountFCFA)}</span>
                  </div>
                )}
                <div className="pt-2 border-t border-slate-200 dark:border-white/[0.08] flex items-center justify-between">
                  <span className="text-sm font-semibold text-slate-900 dark:text-white">Net à payer en espèces</span>
                  <span className="text-xl font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400">{formatFCFA(ticket.totalFCFA)}</span>
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-2 gap-2">
                  <label className="text-xs font-medium text-slate-600 dark:text-slate-300">Espèces reçues du client (FCFA)</label>
                  <div className="flex items-center gap-3">
                    <button type="button" onClick={() => setCashInput(0)} className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer">
                      <RotateCcw className="w-3 h-3" /><span>Effacer</span>
                    </button>
                    <button type="button" onClick={() => setCashInput(ticket.totalFCFA)} className="text-xs font-medium text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer">
                      Compte exact
                    </button>
                  </div>
                </div>

                <input
                  type="number" min={0} step={500} value={cashInput}
                  onChange={(e) => setCashInput(Math.max(0, Math.round(Number(e.target.value))))}
                  className="w-full min-h-[48px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-4 text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
                />

                <div className="mt-2 flex flex-wrap gap-1.5">
                  {CFA_QUICK_DELTAS.map((delta) => (
                    <button
                      key={delta} type="button"
                      onClick={() => setCashInput((prev) => prev + delta)}
                      className="min-h-[32px] px-2.5 rounded-lg bg-cyan-500/10 border border-cyan-500/30 text-[11px] font-mono font-semibold text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/20 cursor-pointer"
                    >
                      +{delta.toLocaleString('fr-FR')}
                    </button>
                  ))}
                </div>

                <div className="mt-2 grid grid-cols-3 gap-2">
                  {CFA_BILLS.map((bill) => (
                    <motion.button
                      key={bill} type="button" whileHover={{ scale: 1.03, y: -1 }} whileTap={{ scale: 0.96 }}
                      onClick={() => setCashInput(bill)}
                      className={`min-h-[40px] rounded-xl text-xs font-mono tabular-nums font-medium border transition-colors cursor-pointer ${
                        cashInput === bill
                          ? 'bg-emerald-500/15 border-emerald-500 text-emerald-500 shadow-[0_6px_16px_-4px_rgba(16,185,129,0.4)]'
                          : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      {formatFCFA(bill)}
                    </motion.button>
                  ))}
                </div>
              </div>

              <div className={`flex items-center justify-between rounded-xl border px-4 py-3 ${
                isSufficient
                  ? 'bg-emerald-500/10 border-emerald-500/30 shadow-[0_8px_20px_-6px_rgba(16,185,129,0.3)]'
                  : 'bg-rose-500/10 border-rose-500/30'
              }`}>
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">
                  {isSufficient ? 'Monnaie à rendre' : 'Reste à recevoir'}
                </span>
                <span className={`text-lg font-bold font-mono tabular-nums ${isSufficient ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-500'}`}>
                  {formatFCFA(isSufficient ? changeDue : missingAmount)}
                </span>
              </div>

              <div className="space-y-2">
                <motion.button
                  whileHover={BUTTON_HOVER} whileTap={BUTTON_TAP} type="button"
                  disabled={submitting || !isSufficient || !cashSessionOpen || isQueuedOffline}
                  onClick={handleConfirm}
                  className={`w-full min-h-[48px] rounded-xl disabled:opacity-45 font-semibold text-sm cursor-pointer inline-flex items-center justify-center gap-2 ${
                    !isOnline ? 'bg-amber-500 hover:bg-amber-400 text-slate-950' : 'bg-emerald-500 hover:bg-emerald-400 text-slate-950 erp-cta-emerald'
                  }`}
                >
                  {!isOnline ? (
                    <><Database className="w-4 h-4" /><span>{submitting ? 'Mise en file...' : 'Enregistrer en file hors-ligne (IndexedDB)'}</span></>
                  ) : (
                    <span>{submitting ? 'Validation serveur...' : 'Confirmer encaissement espèces'}</span>
                  )}
                </motion.button>
                {networkFallbackReady && isOnline && !isQueuedOffline && (
                  <motion.button
                    whileTap={BUTTON_TAP} type="button" disabled={submitting || !isSufficient || !cashSessionOpen}
                    onClick={handleQueueOffline}
                    className="w-full min-h-[44px] rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-amber-600 dark:text-amber-300 font-semibold text-xs cursor-pointer inline-flex items-center justify-center gap-2"
                  >
                    <Database className="w-4 h-4" /><span>Sauvegarder en file locale IndexedDB en attendant le serveur</span>
                  </motion.button>
                )}
              </div>
            </>
          )}
        </div>
      </motion.div>
    </motion.div>
  );
};
