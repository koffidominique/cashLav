import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Banknote,
  CalendarRange,
  FileDown,
  History,
  Lock,
  MinusCircle,
  PlusCircle,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  Unlock,
  WifiOff,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey, type SessionContext } from '../lib/api.ts';
import {
  buildClosureReceiptData,
  buildWashReceiptData,
  exportReceiptToPDFAsync,
  type ReceiptDocumentData,
} from '../lib/receiptExport.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  EASE_OUT_EXPO,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import { CashClosuresHistoryPanel } from './CashClosuresHistoryPanel.tsx';
import {
  EXPENSE_CATEGORY_LABELS,
  formatFCFA,
  type CashDenominationCount,
  type CashLedgerEntry,
  type ExpenseCategory,
  type UserRole,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface CashRegisterViewProps {
  workspace: WorkspaceSnapshot;
  sessionCtx: SessionContext;
  actorRole: UserRole;
  queuedTicketIds?: Set<string>;
  onOpenRegister: (openingFloatFCFA: number, idempotencyKey: string) => Promise<void>;
  onAddExpense: (
    payload: {
      category: ExpenseCategory;
      description: string;
      amountFCFA: number;
      washerId?: string;
    },
    idempotencyKey: string
  ) => Promise<void>;
  onRefund: (
    payload: { parentEntryId: string; amountFCFA: number; reason: string },
    idempotencyKey: string
  ) => Promise<void>;
  onCloseRegister: (
    payload: { countedCashFCFA?: number; denominations?: CashDenominationCount },
    idempotencyKey: string
  ) => Promise<void>;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (receipt: ReceiptDocumentData) => void;
  onOpenNewTicket: () => void;
}

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'PRODUITS',
  'CARBURANT_GROUPE',
  'EAU_SODECI',
  'AVANCE_LAVEUR',
  'DIVERS',
];

const ENTRY_TYPE_LABELS: Record<CashLedgerEntry['entryType'], string> = {
  OPENING_FLOAT: 'Fond initial',
  PAYMENT_IN: 'Encaissement',
  EXPENSE_OUT: 'Sortie / Dépense',
  REFUND_OUT: 'Remboursement',
  COMPENSATION_ADJUSTMENT: 'Ajustement',
};

const EMPTY_DENOMS: CashDenominationCount = {
  b10000: 0,
  b5000: 0,
  b2000: 0,
  b1000: 0,
  b500: 0,
  coins: 0,
};

export const CashRegisterView: React.FC<CashRegisterViewProps> = ({
  workspace,
  sessionCtx,
  actorRole,
  queuedTicketIds,
  onOpenRegister,
  onAddExpense,
  onRefund,
  onCloseRegister,
  onOpenCheckout,
  onOpenReceipt,
}) => {
  const isOnline = useOnlineStatus();
  const openSession = workspace.cashSessions.find((s) => s.status === 'OUVERTE');
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const archivedCount = workspace.cashSessions.filter((s) => s.status === 'CLOTUREE').length;

  const [cashSubTab, setCashSubTab] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');
  const [floatInput, setFloatInput] = useState(25000);
  const [showCloseBox, setShowCloseBox] = useState(false);
  const [denoms, setDenoms] = useState<CashDenominationCount>(EMPTY_DENOMS);

  const [expCategory, setExpCategory] = useState<ExpenseCategory>('CARBURANT_GROUPE');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState<number>(2000);
  const [expWasherId, setExpWasherId] = useState<string>(workspace.washers[0]?.id ?? '');

  const [refundTarget, setRefundTarget] = useState<CashLedgerEntry | null>(null);
  const [refundAmount, setRefundAmount] = useState<number>(0);
  const [refundReason, setRefundReason] = useState<string>('');
  const [receiptQuery, setReceiptQuery] = useState<string>('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const readyTickets = workspace.tickets.filter((t) => t.status === 'PRET_A_ENCAISSER');
  const paidTickets = useMemo(() => {
    const q = receiptQuery.trim().toLowerCase();
    return workspace.tickets
      .filter((t) => t.status === 'PAYE_ESPECES')
      .filter(
        (t) =>
          !q ||
          t.ticketNumber.toLowerCase().includes(q) ||
          t.licensePlate.toLowerCase().includes(q) ||
          t.clientName.toLowerCase().includes(q)
      );
  }, [workspace.tickets, receiptQuery]);

  const canAuthorizeRefund =
    workspace.plan.entitlements.allowCompensatingRefunds &&
    (actorRole === 'TENANT_ADMIN' || actorRole === 'STATION_MANAGER' || actorRole === 'SUPERADMIN');

  const countedFromDenoms = useMemo(() => {
    return (
      denoms.b10000 * 10000 +
      denoms.b5000 * 5000 +
      denoms.b2000 * 2000 +
      denoms.b1000 * 1000 +
      denoms.b500 * 500 +
      denoms.coins
    );
  }, [denoms]);

  const refundedByParent = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of workspace.cashLedger) {
      if (entry.entryType === 'REFUND_OUT' && entry.parentEntryId) {
        map[entry.parentEntryId] = (map[entry.parentEntryId] || 0) + entry.amountFCFA;
      }
    }
    return map;
  }, [workspace.cashLedger]);

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onOpenRegister(floatInput, generateIdempotencyKey(`open-${workspace.activeStationId}`));
      setFeedback('Session de caisse espèces ouverte et journalisée.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur ouverture caisse');
    } finally {
      setBusy(false);
    }
  };

  const handleExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !expDesc.trim() || expAmount <= 0) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onAddExpense(
        {
          category: expCategory,
          description: expDesc.trim(),
          amountFCFA: expAmount,
          washerId: expCategory === 'AVANCE_LAVEUR' ? expWasherId : undefined,
        },
        generateIdempotencyKey(`exp-${workspace.activeStationId}`)
      );
      setExpDesc('');
      setFeedback('Sortie de caisse enregistrée au grand livre.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur décaissement');
    } finally {
      setBusy(false);
    }
  };

  const handleClose = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onCloseRegister(
        { countedCashFCFA: countedFromDenoms, denominations: denoms },
        generateIdempotencyKey(`close-${workspace.activeStationId}`)
      );
      setShowCloseBox(false);
      setDenoms(EMPTY_DENOMS);
      setFeedback('Clôture Z par billetage CFA enregistrée.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur clôture Z');
    } finally {
      setBusy(false);
    }
  };

  const handleRefundSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !refundTarget || refundAmount <= 0 || !refundReason.trim()) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onRefund(
        {
          parentEntryId: refundTarget.id,
          amountFCFA: refundAmount,
          reason: refundReason.trim(),
        },
        generateIdempotencyKey(`ref-${refundTarget.id}`)
      );
      setRefundTarget(null);
      setRefundReason('');
      setFeedback('Écriture compensatoire de remboursement ajoutée au grand livre.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur remboursement');
    } finally {
      setBusy(false);
    }
  };

  const updateDenom = (key: keyof CashDenominationCount, raw: string) => {
    const val = Math.max(0, Math.round(Number(raw) || 0));
    setDenoms((prev) => ({ ...prev, [key]: val }));
  };

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar: Active Session vs Past Closures Archive */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Mode caisse espèces"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-white dark:bg-[#131A26] erp-surface p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={cashSubTab === 'ACTIVE'}
            onClick={() => setCashSubTab('ACTIVE')}
            className={`relative min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${cashSubTab === 'ACTIVE'
              ? 'text-slate-950'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
          >
            {cashSubTab === 'ACTIVE' && (
              <motion.span
                layoutId="cash-subtab-pill"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-lg bg-cyan-500 shadow-[0_6px_16px_-4px_rgba(6,182,212,0.5)]"
              />
            )}
            <Banknote className="relative z-10 w-4 h-4 shrink-0" />
            <span className="relative z-10">Caisse active & Grand livre</span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={cashSubTab === 'HISTORY'}
            onClick={() => setCashSubTab('HISTORY')}
            className={`relative min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${cashSubTab === 'HISTORY'
              ? 'text-slate-950'
              : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
              }`}
          >
            {cashSubTab === 'HISTORY' && (
              <motion.span
                layoutId="cash-subtab-pill"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-lg bg-cyan-500 shadow-[0_6px_16px_-4px_rgba(6,182,212,0.5)]"
              />
            )}
            <History className="relative z-10 w-4 h-4 shrink-0" />
            <span className="relative z-10">
              Historique & Clôtures passées ({archivedCount})
            </span>
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
          <CalendarRange className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
          <span>Audit journalier par date & récapitulatif gérant FCFA</span>
        </div>
      </div>

      {cashSubTab === 'HISTORY' ? (
        <CashClosuresHistoryPanel
          workspace={workspace}
          sessionCtx={sessionCtx}
          actorRole={actorRole}
          onOpenReceipt={onOpenReceipt}
        />
      ) : (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenNewTicket}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-white text-sm font-semibold transition-all shadow-[0_6px_16px_-4px_rgba(6,182,212,0.5)]"
            >
              <PlusCircle className="w-5 h-5 shrink-0" />
              Nouveau Ticket de Lavage
            </button>
          </div>
          {!isOnline && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 text-xs font-medium text-amber-500 flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>
                Mode hors-ligne : la consultation du grand livre reste disponible, mais toute opération de caisse est bloquée pour garantir l’intégrité financière.
              </span>
            </div>
          )}

          <AnimatePresence>
            {feedback && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs font-medium text-emerald-500"
              >
                {feedback}
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {errorMsg && (
              <motion.div
                initial={{ opacity: 0, y: -8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -8 }}
                className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs font-medium text-rose-500"
              >
                {errorMsg}
              </motion.div>
            )}
          </AnimatePresence>

          {/* Register Status Header */}
          {!openSession ? (
            <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900 dark:text-white">
                    Caisse espèces fermée · {activeStation?.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                    Saisissez le fond de caisse initial pour ouvrir une session irréversible sur cette station.
                  </p>
                </div>
                <form onSubmit={handleOpen} className="flex flex-wrap items-center gap-3">
                  <input
                    type="number"
                    min={0}
                    step={500}
                    value={floatInput}
                    onChange={(e) => setFloatInput(Math.max(0, Math.round(Number(e.target.value))))}
                    className="min-h-[44px] w-44 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="submit"
                    disabled={busy || !isOnline}
                    className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-sm font-semibold erp-cta-emerald inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Unlock className="w-4 h-4" />
                    <span>Ouvrir la caisse</span>
                  </motion.button>
                </form>
              </div>
            </section>
          ) : (
            <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                    Caisse espèces · {activeStation?.name}
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Ouverte à{' '}
                    {new Date(openSession.openedAt).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}{' '}
                    par {openSession.openedBy} · Solde recalculé depuis le grand livre
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="button"
                    onClick={() => onOpenReceipt(buildClosureReceiptData(openSession, workspace))}
                    className="min-h-[44px] px-3.5 rounded-xl erp-surface-sub text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <Printer className="w-4 h-4 text-cyan-500" />
                    <span>Ticket Z provisoire</span>
                  </motion.button>

                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="button"
                    disabled={!isOnline}
                    onClick={() => setShowCloseBox(!showCloseBox)}
                    className="min-h-[44px] px-4 rounded-xl erp-surface-sub disabled:opacity-45 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Lock className="w-4 h-4" />
                    <span>Clôture Z (Billetage CFA)</span>
                  </motion.button>
                </div>
              </div>

              <motion.div
                variants={STAGGER_CONTAINER}
                initial="hidden"
                animate="visible"
                className="grid grid-cols-2 lg:grid-cols-5 gap-3.5"
              >
                <motion.div
                  variants={STAGGER_ITEM}
                  whileHover={CARD_HOVER_LIFT}
                  className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">Fond initial</div>
                  <div className="mt-1.5 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatFCFA(openSession.openingFloatFCFA)}
                  </div>
                </motion.div>
                <motion.div
                  variants={STAGGER_ITEM}
                  whileHover={CARD_HOVER_LIFT}
                  className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">Entrées lavages</div>
                  <div className="mt-1.5 text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-500">
                    +{formatFCFA(openSession.totalCashInFCFA)}
                  </div>
                </motion.div>
                <motion.div
                  variants={STAGGER_ITEM}
                  whileHover={CARD_HOVER_LIFT}
                  className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">Sorties & avances</div>
                  <div className="mt-1.5 text-base sm:text-lg font-bold font-mono tabular-nums text-rose-500">
                    -{formatFCFA(openSession.totalCashOutFCFA)}
                  </div>
                </motion.div>
                <motion.div
                  variants={STAGGER_ITEM}
                  whileHover={CARD_HOVER_LIFT}
                  className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4"
                >
                  <div className="text-xs text-slate-500 dark:text-slate-400">Remboursements</div>
                  <div className="mt-1.5 text-base sm:text-lg font-bold font-mono tabular-nums text-amber-500">
                    -{formatFCFA(openSession.totalRefundsFCFA)}
                  </div>
                </motion.div>
                <motion.div
                  variants={STAGGER_ITEM}
                  whileHover={CARD_HOVER_LIFT}
                  className="col-span-2 lg:col-span-1 rounded-xl bg-cyan-500/12 border border-cyan-500/35 shadow-[0_12px_26px_-10px_rgba(6,182,212,0.4)] p-4"
                >
                  <div className="text-xs text-cyan-700 dark:text-cyan-300">Tiroir théorique</div>
                  <div className="mt-1.5 text-base sm:text-lg font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                    {formatFCFA(openSession.expectedCashFCFA)}
                  </div>
                </motion.div>
              </motion.div>

              <AnimatePresence>
                {showCloseBox && (
                  <motion.form
                    initial={{ opacity: 0, y: -10, scale: 0.985 }}
                    animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.22, ease: EASE_OUT_EXPO } }}
                    exit={{ opacity: 0, y: -8, scale: 0.985, transition: { duration: 0.16 } }}
                    onSubmit={handleClose}
                    className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 sm:p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">
                          Comptage physique par coupure FCFA
                        </h3>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          Indiquez le nombre de billets présents dans le tiroir pour verrouiller la clôture Z
                        </p>
                      </div>
                      <div className="text-xs font-mono tabular-nums">
                        <span className="text-slate-500">Écart estimé : </span>
                        <span
                          className={`font-bold ${countedFromDenoms - openSession.expectedCashFCFA === 0
                            ? 'text-emerald-500'
                            : 'text-amber-500'
                            }`}
                        >
                          {formatFCFA(countedFromDenoms - openSession.expectedCashFCFA)}
                        </span>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                      {[
                        { key: 'b10000' as const, label: 'Billets 10 000' },
                        { key: 'b5000' as const, label: 'Billets 5 000' },
                        { key: 'b2000' as const, label: 'Billets 2 000' },
                        { key: 'b1000' as const, label: 'Billets 1 000' },
                        { key: 'b500' as const, label: 'Billets 500' },
                        { key: 'coins' as const, label: 'Pièces (FCFA)' },
                      ].map((field) => (
                        <div key={field.key}>
                          <label className="block text-[11px] font-medium text-slate-500 dark:text-slate-400 mb-1">
                            {field.label}
                          </label>
                          <input
                            type="number"
                            min={0}
                            step={field.key === 'coins' ? 50 : 1}
                            value={denoms[field.key]}
                            onChange={(e) => updateDenom(field.key, e.target.value)}
                            className="w-full min-h-[42px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                          />
                        </div>
                      ))}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-200 dark:border-white/[0.06]">
                      <div className="text-xs text-slate-600 dark:text-slate-300 font-mono tabular-nums">
                        Total compté : <strong className="text-slate-900 dark:text-white">{formatFCFA(countedFromDenoms)}</strong>
                      </div>
                      <motion.button
                        whileHover={BUTTON_HOVER}
                        whileTap={BUTTON_TAP}
                        type="submit"
                        disabled={busy || !isOnline}
                        className="min-h-[44px] px-5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan cursor-pointer whitespace-nowrap"
                      >
                        Valider clôture Z irréversible
                      </motion.button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>
            </section>
          )}

          {/* Pending Cash Checkouts + New Expense */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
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
                            className={`min-h-[42px] px-3.5 rounded-xl disabled:opacity-60 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer ${queuedTicketIds?.has(t.id)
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

              {/* Compensating Refund Inline Drawer */}
              <AnimatePresence>
                {refundTarget && (
                  <motion.form
                    initial={{ opacity: 0, y: -10, scale: 0.98 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: -8, scale: 0.98 }}
                    onSubmit={handleRefundSubmit}
                    className="rounded-xl bg-amber-500/10 border border-amber-500/35 shadow-[0_12px_28px_-10px_rgba(245,158,11,0.35)] p-4 space-y-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 text-xs font-semibold text-amber-600 dark:text-amber-300">
                        <ShieldAlert className="w-4 h-4 shrink-0" />
                        <span>Écriture compensatoire sur {refundTarget.reason}</span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setRefundTarget(null)}
                        className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                      >
                        Annuler
                      </button>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300">
                      L’encaissement initial reste figé dans le grand livre. Une ligne négative (REFUND_OUT) sera créée.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                      <input
                        type="number"
                        min={100}
                        max={refundTarget.amountFCFA - (refundedByParent[refundTarget.id] || 0)}
                        step={100}
                        value={refundAmount}
                        onChange={(e) => setRefundAmount(Math.max(0, Math.round(Number(e.target.value))))}
                        className="min-h-[42px] rounded-xl bg-white dark:bg-[#0B0F17] erp-surface-sub px-3 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                        required
                      />
                      <input
                        type="text"
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder="Motif obligatoire (ex: Erreur tarifaire)"
                        className="sm:col-span-2 min-h-[42px] rounded-xl bg-white dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                        required
                      />
                    </div>
                    <div className="flex justify-end">
                      <motion.button
                        whileHover={BUTTON_HOVER}
                        whileTap={BUTTON_TAP}
                        type="submit"
                        disabled={busy || !isOnline || !openSession}
                        className="min-h-[40px] px-4 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-45 text-slate-950 text-xs font-semibold cursor-pointer"
                      >
                        Valider remboursement compensatoire
                      </motion.button>
                    </div>
                  </motion.form>
                )}
              </AnimatePresence>

              {/* Irreversible Cash Ledger */}
              <div className="pt-4 border-t border-slate-100 dark:border-white/[0.08]">
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-900 dark:text-white">
                      Grand livre irréversible ({workspace.cashLedger.length})
                    </h4>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      Journal immuable (append-only) : aucune écriture supprimable ou modifiable
                    </p>
                  </div>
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
                        const canRefundThis =
                          entry.entryType === 'PAYMENT_IN' &&
                          refundableRemaining > 0 &&
                          canAuthorizeRefund &&
                          Boolean(openSession);

                        const linkedTicket = entry.ticketId
                          ? workspace.tickets.find((t) => t.id === entry.ticketId)
                          : undefined;

                        return (
                          <tr key={entry.id} className="align-top hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors">
                            <td className="py-2.5 pr-3 font-mono text-[11px] text-slate-500 dark:text-slate-400 whitespace-nowrap">
                              {new Date(entry.createdAt).toLocaleString('fr-FR', {
                                day: '2-digit',
                                month: '2-digit',
                                hour: '2-digit',
                                minute: '2-digit',
                              })}
                            </td>
                            <td className="py-2.5 pr-3 whitespace-nowrap">
                              <span
                                className={`text-[11px] font-medium ${entry.entryType === 'PAYMENT_IN'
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
                            </td>
                            <td className="py-2.5 pr-3">
                              <div className="text-slate-800 dark:text-slate-200">{entry.reason}</div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                                {entry.operatorName}
                                {alreadyRefunded > 0 ? ` · Remboursé ${formatFCFA(alreadyRefunded)}` : ''}
                              </div>
                            </td>
                            <td
                              className={`py-2.5 pr-3 text-right font-mono tabular-nums font-semibold whitespace-nowrap ${entry.direction === 'IN' ? 'text-emerald-500' : 'text-rose-500'
                                }`}
                            >
                              {entry.direction === 'IN' ? '+' : '-'}
                              {formatFCFA(entry.amountFCFA)}
                            </td>
                            <td className="py-2.5 text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                {linkedTicket && entry.entryType === 'PAYMENT_IN' && (
                                  <motion.button
                                    whileHover={{ scale: 1.05 }}
                                    whileTap={{ scale: 0.95 }}
                                    type="button"
                                    onClick={() =>
                                      onOpenReceipt(
                                        buildWashReceiptData(linkedTicket, workspace, entry)
                                      )
                                    }
                                    title="Imprimer / Exporter reçu client"
                                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-cyan-500/35 text-[11px] font-medium text-cyan-600 dark:text-cyan-400 hover:bg-cyan-500/10 cursor-pointer"
                                  >
                                    <Printer className="w-3 h-3" />
                                    <span>Reçu</span>
                                  </motion.button>
                                )}
                                {canRefundThis ? (
                                  <motion.button
                                    whileHover={{ scale: 1.05 }}
                                    whileTap={{ scale: 0.95 }}
                                    type="button"
                                    disabled={!isOnline}
                                    onClick={() => {
                                      setRefundTarget(entry);
                                      setRefundAmount(refundableRemaining);
                                      setRefundReason('');
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-amber-500/35 text-[11px] font-medium text-amber-500 hover:bg-amber-500/10 disabled:opacity-45 cursor-pointer"
                                  >
                                    <RotateCcw className="w-3 h-3" />
                                    <span>Rembourser</span>
                                  </motion.button>
                                ) : !linkedTicket ? (
                                  <span className="text-[11px] text-slate-400">—</span>
                                ) : null}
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

            {/* Expense Entry & Recent Session Closures */}
            <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
              <div>
                <h3 className="text-base font-semibold text-slate-900 dark:text-white">
                  Sortie de caisse / Dépense espèces
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Carburant groupe, produits, avances laveurs, SODECI
                </p>
              </div>

              <form onSubmit={handleExpense} className="space-y-3">
                <select
                  value={expCategory}
                  onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {EXPENSE_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>

                {expCategory === 'AVANCE_LAVEUR' && (
                  <select
                    value={expWasherId}
                    onChange={(e) => setExpWasherId(e.target.value)}
                    className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                  >
                    {workspace.washers.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.fullName}
                      </option>
                    ))}
                  </select>
                )}

                <input
                  type="text"
                  value={expDesc}
                  onChange={(e) => setExpDesc(e.target.value)}
                  placeholder="Libellé (ex: Bidon savon 20L, Gasoil...)"
                  className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-xs text-slate-900 dark:text-white"
                  required
                />

                <div className="flex gap-2">
                  <input
                    type="number"
                    min={100}
                    step={100}
                    value={expAmount}
                    onChange={(e) => setExpAmount(Math.max(0, Math.round(Number(e.target.value))))}
                    className="flex-1 min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                    required
                  />
                  <motion.button
                    whileHover={BUTTON_HOVER}
                    whileTap={BUTTON_TAP}
                    type="submit"
                    disabled={!openSession || busy || !isOnline}
                    className="min-h-[44px] px-4 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 disabled:opacity-45 text-rose-500 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                  >
                    <MinusCircle className="w-4 h-4" />
                    <span>Décaisser</span>
                  </motion.button>
                </div>
              </form>

              <div className="pt-4 border-t border-slate-100 dark:border-white/[0.06] space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    Historique des clôtures Z ({archivedCount})
                  </h4>
                  <button
                    type="button"
                    onClick={() => setCashSubTab('HISTORY')}
                    className="text-[11px] font-semibold text-cyan-600 dark:text-cyan-400 hover:underline cursor-pointer whitespace-nowrap"
                  >
                    Tout voir & exporter →
                  </button>
                </div>
                {archivedCount === 0 ? (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Aucune clôture Z archivée sur cette station.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-100 dark:divide-white/[0.05]">
                    {workspace.cashSessions
                      .filter((s) => s.status === 'CLOTUREE')
                      .slice(0, 5)
                      .map((s) => (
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
                            <span
                              className={`font-mono tabular-nums font-semibold ${(s.varianceFCFA ?? 0) === 0 ? 'text-emerald-500' : 'text-amber-500'
                                }`}
                            >
                              Écart {formatFCFA(s.varianceFCFA ?? 0)}
                            </span>
                            <button
                              type="button"
                              onClick={() => onOpenReceipt(buildClosureReceiptData(s, workspace))}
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
          </div>

          {/* Paid Wash Receipts & Customer Ticket Archive (Thermal / PDF) */}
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
                  type="search"
                  value={receiptQuery}
                  onChange={(e) => setReceiptQuery(e.target.value)}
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
                        <tr
                          key={t.id}
                          className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                        >
                          <td className="py-3 pr-3 font-mono font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                            <div>{t.ticketNumber}</div>
                            <div className="text-[11px] font-normal text-slate-500">
                              {t.paidAt
                                ? new Date(t.paidAt).toLocaleString('fr-FR', {
                                  day: '2-digit',
                                  month: '2-digit',
                                  hour: '2-digit',
                                  minute: '2-digit',
                                })
                                : '—'}
                            </div>
                          </td>
                          <td className="py-3 pr-3">
                            <div className="font-medium text-slate-900 dark:text-white">
                              {t.clientName}
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                              {t.licensePlate} · {t.vehicleModel}
                            </div>
                          </td>
                          <td className="py-3 pr-3 text-slate-600 dark:text-slate-300">
                            {t.packageName}
                          </td>
                          <td className="py-3 pr-3 text-right font-mono tabular-nums font-semibold text-emerald-500 whitespace-nowrap">
                            {formatFCFA(t.totalFCFA)}
                          </td>
                          <td className="py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              <motion.button
                                whileHover={{ scale: 1.04 }}
                                whileTap={BUTTON_TAP}
                                type="button"
                                onClick={() => onOpenReceipt(receiptDoc)}
                                className="min-h-[34px] px-2.5 rounded-lg erp-surface-sub text-[11px] font-medium text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Printer className="w-3.5 h-3.5 text-cyan-500" />
                                <span>Thermique / Aperçu</span>
                              </motion.button>
                              <motion.button
                                whileHover={{ scale: 1.04 }}
                                whileTap={BUTTON_TAP}
                                type="button"
                                onClick={() => void exportReceiptToPDFAsync(receiptDoc, 'a4-pdf')}
                                className="min-h-[34px] px-2.5 rounded-lg border border-emerald-500/35 bg-emerald-500/10 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <FileDown className="w-3.5 h-3.5" />
                                <span>PDF A4</span>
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
        </div>
      )}
    </div>
  );
};