import React, { useCallback, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  Banknote,
  Clock,
  History,
  MinusCircle,
  Plus,
  Printer,
  RotateCcw,
  ShieldAlert,
  Unlock,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey, type SessionContext } from '../lib/api.ts';
import { BUTTON_TAP, MODAL_BACKDROP, MODAL_PANEL } from '../lib/motion.ts';
import {
  EXPENSE_CATEGORY_LABELS,
  formatFCFA,
  type CashDenominationCount,
  type ExpenseCategory,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface MobileCashRegisterProps {
  workspace: WorkspaceSnapshot;
  sessionCtx: SessionContext;
  actorRole: string;
  queuedTicketIds?: Set<string>;
  onOpenRegister: (openingFloatFCFA: number, idempotencyKey: string) => Promise<void>;
  onAddExpense: (
    payload: { category: ExpenseCategory; description: string; amountFCFA: number; washerId?: string },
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
  onOpenReceipt: (receipt: unknown) => void;
}

const DENOMS: Array<{ key: keyof CashDenominationCount; label: string; value: number }> = [
  { key: 'b10000', label: '10 000', value: 10000 },
  { key: 'b5000', label: '5 000', value: 5000 },
  { key: 'b2000', label: '2 000', value: 2000 },
  { key: 'b1000', label: '1 000', value: 1000 },
  { key: 'b500', label: '500', value: 500 },
  { key: 'coins', label: 'Monnaie', value: 0 },
];

const EXPENSE_CATEGORIES: ExpenseCategory[] = [
  'PRODUITS',
  'CARBURANT_GROUPE',
  'EAU_SODECI',
  'AVANCE_LAVEUR',
  'DIVERS',
];

export function MobileCashRegister({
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
}: MobileCashRegisterProps) {
  const isOnline = useOnlineStatus();
  const openSession = workspace.cashSessions.find((s) => s.status === 'OUVERTE');
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const readyTickets = workspace.tickets.filter((t) => t.status === 'PRET_A_ENCAISSER');

  const [view, setView] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');
  const [floatInput, setFloatInput] = useState<string>('');
  const [denoms, setDenoms] = useState<CashDenominationCount>({
    b10000: 0, b5000: 0, b2000: 0, b1000: 0, b500: 0, coins: 0,
  });
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('CARBURANT_GROUPE');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState<number>(0);
  const [showClose, setShowClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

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

  const counted = openSession?.countedCashFCFA ?? countedFromDenoms;
  const expected = openSession?.expectedCashFCFA ?? 0;
  const variance = counted !== undefined ? counted - expected : 0;

  const handleOpen = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !floatInput.trim()) return;
    const amt = Math.max(0, Math.round(Number(floatInput)));
    if (amt <= 0) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onOpenRegister(amt, generateIdempotencyKey(`open-${workspace.activeStationId}`));
      setFloatInput('');
      setFeedback('Caisse ouverte et journalisée.');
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
        { category: expCategory, description: expDesc.trim(), amountFCFA: expAmount },
        generateIdempotencyKey(`exp-${workspace.activeStationId}`)
      );
      setExpDesc('');
      setExpAmount(0);
      setFeedback('Sortie enregistrée au grand livre.');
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
        { countedCashFCFA: counted, denominations: denoms },
        generateIdempotencyKey(`close-${workspace.activeStationId}`)
      );
      setShowClose(false);
      setDenoms({ b10000: 0, b5000: 0, b2000: 0, b1000: 0, b500: 0, coins: 0 });
      setFeedback('Clôture Z enregistrée.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur clôture Z');
    } finally {
      setBusy(false);
    }
  };

  const updateDenom = (key: keyof CashDenominationCount, delta: number) => {
    setDenoms((prev) => {
      const next = Math.max(0, (prev[key] ?? 0) + delta);
      return { ...prev, [key]: next };
    });
  };

  const countedDisplay = formatFCFA(counted);
  const expectedDisplay = formatFCFA(expected);
  const sessionBadge = openSession
    ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-500'
    : 'bg-rose-500/15 border border-rose-500/40 text-rose-500';
  const sessionLabel = openSession ? 'Ouverte' : 'Fermée';

  return (
    <div className="space-y-3 pt-2 pb-24">
      {/* Station + Session status */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="px-4 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            Caisse · {activeStation?.name}
          </h2>
          <span className={`text-[10px] font-medium px-2 py-1 rounded-full ${sessionBadge}`}>
            {sessionLabel}
          </span>
        </div>
        {openSession && (
          <div className="flex items-center justify-between text-[10px] text-slate-500 dark:text-slate-400">
            <span>Ouverte le {new Date(openSession.openedAt).toLocaleDateString('fr-CI', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
            <span className="font-mono">{formatFCFA(openSession.openingFloatFCFA)} fond</span>
          </div>
        )}
      </motion.div>

      {!openSession ? (
        <motion.div
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          className="px-4 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-3"
        >
          <div className="space-y-3">
            <div>
              <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1.5">
                Fond de caisse initial (FCFA)
              </label>
              <input
                type="tel"
                value={floatInput}
                onChange={(e) => {
                  const v = e.target.value.replace(/[^0-9]/g, '');
                  setFloatInput(v);
                }}
                placeholder="Ex: 25000"
                className="w-full min-h-[44px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3.5 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </div>
            <motion.button
              whileTap={BUTTON_TAP}
              type="submit"
              form="open-form"
              disabled={!isOnline || !floatInput.trim()}
              onClick={handleOpen}
              className={`w-full min-h-[48px] rounded-xl text-[11px] font-semibold disabled:opacity-45 whitespace-nowrap cursor-pointer ${
                !isOnline || !floatInput.trim()
                  ? 'bg-slate-200 dark:bg-white/[0.05] text-slate-400 dark:text-slate-500'
                  : 'bg-cyan-500 hover:bg-cyan-400 erp-cta-cyan'
              }`}
            >
              Ouvrir la caisse
            </motion.button>
          </div>
        </motion.div>
      ) : (
        <>
          {/* Ready to pay tickets */}
          {readyTickets.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="px-4 space-y-2"
            >
              <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-100 dark:border-white/[0.06]">
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
                  À encaisser
                </span>
              </div>
              <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {readyTickets.map((ticket) => (
                  <motion.div
                    key={ticket.id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    className="px-3 py-3 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 text-xs">
                        <span className="font-mono font-semibold text-slate-900 dark:text-white">
                          {ticket.licensePlate}
                        </span>
                        <span className="text-[9px] bg-emerald-500/15 text-emerald-500 px-1.5 py-0.5 rounded">
                          Prêt
                        </span>
                      </div>
                      <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400">
                        {ticket.packageName}
                      </div>
                    </div>
                    <div className="text-right min-w-[72px]">
                      <div className="text-xs font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                        {formatFCFA(ticket.totalFCFA)}
                      </div>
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
          )}

          {/* KPI row */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="px-4 grid grid-cols-2 gap-2"
          >
            <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0F17] p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">Encaissé ce jour</div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatFCFA(openSession.totalCashInFCFA)}
              </div>
            </div>
            <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0F17] p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">Sorties ce jour</div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {formatFCFA(openSession.totalCashOutFCFA)}
              </div>
            </div>
          </motion.div>

          {/* Quick actions */}
          <motion.div
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            className="px-4 grid grid-cols-2 gap-2"
          >
            <motion.button
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => setView('ACTIVE')}
              className={`min-h-[44px] rounded-xl border-2 px-3 py-2 text-[10px] font-medium transition-colors cursor-pointer ${
                view === 'ACTIVE'
                  ? 'bg-cyan-500/10 border-cyan-500 text-cyan-600 dark:text-cyan-400'
                  : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200/60 dark:border-white/[0.06] text-slate-600 dark:text-slate-300'
              }`}
            >
              <Clock className="w-4 h-4 shrink-0" />
              <span className="mt-0.5">Encaissement</span>
            </motion.button>
            <motion.button
              whileTap={BUTTON_TAP}
              type="button"
              onClick={() => setView('HISTORY')}
              className={`min-h-[44px] rounded-xl border-2 px-3 py-2 text-[10px] font-medium transition-colors cursor-pointer ${
                view === 'HISTORY'
                  ? 'bg-cyan-500/10 border-cyan-500 text-cyan-600 dark:text-cyan-400'
                  : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200/60 dark:border-white/[0.06] text-slate-600 dark:text-slate-300'
              }`}
            >
              <History className="w-4 h-4 shrink-0" />
              <span className="mt-0.5">Historique</span>
            </motion.button>
          </motion.div>

          {view === 'ACTIVE' && (
            <>
              {/* Add expense */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="px-4 mt-3 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-3"
              >
                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-white/[0.06] mb-2">
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Nouvelle dépense
                  </span>
                </div>
                <form onSubmit={handleExpense} className="space-y-2">
                  <div>
                    <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                      Catégorie
                    </label>
                    <select
                      value={expCategory}
                      onChange={(e) => setExpCategory(e.target.value as ExpenseCategory)}
                      className="w-full min-h-[36px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs text-slate-900 dark:text-white"
                    >
                      {EXPENSE_CATEGORIES.map((cat) => (
                        <option key={cat} value={cat}>
                          {EXPENSE_CATEGORY_LABELS[cat]}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Montant
                      </label>
                      <input
                        type="number"
                        value={expAmount}
                        onChange={(e) => setExpAmount(Math.max(0, Number(e.target.value) || 0))}
                        className="w-full min-h-[36px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-medium text-slate-600 dark:text-slate-300 mb-1">
                        Libellé
                      </label>
                      <input
                        type="text"
                        value={expDesc}
                        onChange={(e) => setExpDesc(e.target.value)}
                        className="w-full min-h-[36px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-xs text-slate-900 dark:text-white"
                      />
                    </div>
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

              {/* Cash counting / Close */}
              <motion.div
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className="px-4 mt-3 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-3"
              >
                <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-white/[0.06] mb-2">
                  <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                    Billetage de clôture
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5 mb-3">
                  {DENOMS.map((d) => (
                    <div key={d.key} className="flex flex-col items-center gap-1">
                      <button
                        type="button"
                        onClick={() => updateDenom(d.key, 1)}
                        className="min-h-[32px] w-8 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-[10px] font-medium text-slate-900 dark:text-white cursor-pointer"
                      >
                        +
                      </button>
                      <span className={`text-xs font-mono tabular-nums font-bold ${
                        denoms[d.key] > 0 ? 'text-cyan-600 dark:text-cyan-400' : 'text-slate-500 dark:text-slate-400'
                      }`}>
                        {denoms[d.key]}
                      </span>
                      <button
                        type="button"
                        onClick={() => updateDenom(d.key, -1)}
                        disabled={denoms[d.key] <= 0}
                        className="min-h-[32px] w-8 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub text-[10px] font-medium text-slate-400 dark:text-slate-500 cursor-pointer disabled:opacity-30"
                      >
                        –
                      </button>
                      <span className="text-[9px] text-slate-400 dark:text-slate-500">{d.label}</span>
                    </div>
                  ))}
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs">
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Total compté</span>
                    <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {countedDisplay}
                    </div>
                  </div>
                  <div>
                    <span className="text-slate-500 dark:text-slate-400">Théorique</span>
                    <div className="font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                      {expectedDisplay}
                    </div>
                  </div>
                </div>
                {variance !== 0 && (
                  <div className={`mt-1.5 px-2 py-1 rounded text-[10px] font-medium ${
                    variance > 0 ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                  }`}>
                    {variance > 0 ? 'Excédent' : 'Manquant'} {formatFCFA(Math.abs(variance))}
                  </div>
                )}
                <motion.button
                  whileTap={BUTTON_TAP}
                  type="button"
                  onClick={() => setShowClose(true)}
                  className="w-full min-h-[40px] rounded-xl border-2 border-cyan-500/30 bg-cyan-500/10 text-[10px] font-semibold text-cyan-600 dark:text-cyan-400 cursor-pointer"
                >
                  Clôturer la caisse (Z)
                </motion.button>
              </motion.div>
            </>
          )}

          {view === 'HISTORY' && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="px-4 mt-3 rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-3"
            >
              <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-white/[0.06] mb-2">
                <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                  Écritures récentes
                </span>
              </div>
              <div className="space-y-2">
                {workspace.cashLedger.slice(0, 8).map((entry) => (
                  <div key={entry.id} className="px-3 py-2.5 flex items-center justify-between gap-3 rounded-lg bg-slate-50 dark:bg-[#0B0F17]">
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-white truncate">
                        {entry.reason}
                      </div>
                      <div className="text-[9px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                        <span>{new Date(entry.createdAt).toLocaleString('fr-CI', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}</span>
                        <span className="opacity-60">·</span>
                        <span>{entry.operatorName}</span>
                      </div>
                    </div>
                    <span className={`font-mono tabular-nums font-bold text-xs ${
                      entry.direction === 'IN' ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'
                    }`}>
                      {entry.direction === 'IN' ? '+' : '-'}{formatFCFA(entry.amountFCFA)}
                    </span>
                  </div>
                ))}
                {workspace.cashLedger.length === 0 && (
                  <div className="px-3 py-4 text-center text-[10px] text-slate-500 dark:text-slate-400">
                    Aucune écriture pour le moment.
                  </div>
                )}
              </div>
            </motion.div>
          )}
        </>
      )}

      {/* Close dialog */}
      {showClose && (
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
            onSubmit={handleClose}
            className="w-full max-w-md rounded-2xl bg-white dark:bg-[#131A26] erp-modal p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900 dark:text-white">
                Clôturer la caisse
              </h2>
              <button
                type="button"
                onClick={() => setShowClose(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Total compté : <span className="font-mono font-semibold">{countedDisplay}</span> ·
              Théorique : <span className="font-mono font-semibold">{expectedDisplay}</span>
            </p>
            {variance !== 0 && (
              <div className={`rounded-lg px-3 py-2 text-[10px] font-medium ${
                variance > 0 ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-600 dark:text-emerald-400' : 'bg-rose-500/15 border border-rose-500/40 text-rose-600 dark:text-rose-400'
              }`}>
                {variance > 0 ? 'Excédent' : 'Manquant'} {formatFCFA(Math.abs(variance))}
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <motion.button
                whileTap={BUTTON_TAP}
                type="button"
                onClick={() => setShowClose(false)}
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
      )}

      {feedback && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className="px-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium"
        >
          {feedback}
        </motion.div>
      )}
      {errorMsg && (
        <motion.div
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -8 }}
          className="px-4 rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-500 font-medium"
        >
          {errorMsg}
        </motion.div>
      )}
    </div>
  );
}
