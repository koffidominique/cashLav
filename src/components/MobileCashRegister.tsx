import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { Clock, History } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey, type SessionContext } from '../lib/api.ts';
import { BUTTON_TAP } from '../lib/motion.ts';
import { EMPTY_DENOMS } from './cashRegisterContract.ts';
import { MobileCashCountingCard, MobileCloseDialog } from '../features/cash/components/MobileCashCountingCard.tsx';
import {
  MobileExpenseFormCard,
  MobileLedgerHistoryCard,
  MobileOpenRegisterCard,
  MobileReadyTicketsSection,
} from '../features/cash/components/MobileCashPanels.tsx';
import { computeCountedFromDenoms } from '../features/cash/utils/cashCalculations.ts';
import {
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
  onAddExpense: (payload: { category: ExpenseCategory; description: string; amountFCFA: number; washerId?: string }, idempotencyKey: string) => Promise<void>;
  onRefund: (payload: { parentEntryId: string; amountFCFA: number; reason: string }, idempotencyKey: string) => Promise<void>;
  onCloseRegister: (payload: { countedCashFCFA?: number; denominations?: CashDenominationCount }, idempotencyKey: string) => Promise<void>;
  onOpenCheckout: (ticket: WashTicket) => void;
  onOpenReceipt: (receipt: unknown) => void;
}

export function MobileCashRegister({
  workspace,
  queuedTicketIds,
  onOpenRegister,
  onAddExpense,
  onCloseRegister,
  onOpenCheckout,
}: MobileCashRegisterProps) {
  const isOnline = useOnlineStatus();
  const openSession = workspace.cashSessions.find((s) => s.status === 'OUVERTE');
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const readyTickets = workspace.tickets.filter((t) => t.status === 'PRET_A_ENCAISSER');

  const [view, setView] = useState<'ACTIVE' | 'HISTORY'>('ACTIVE');
  const [floatInput, setFloatInput] = useState<string>('');
  const [denoms, setDenoms] = useState<CashDenominationCount>(EMPTY_DENOMS);
  const [expCategory, setExpCategory] = useState<ExpenseCategory>('CARBURANT_GROUPE');
  const [expDesc, setExpDesc] = useState('');
  const [expAmount, setExpAmount] = useState<number>(0);
  const [showClose, setShowClose] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const counted = useMemo(() => computeCountedFromDenoms(denoms), [denoms]);
  const expected = openSession?.expectedCashFCFA ?? 0;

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
        generateIdempotencyKey(`exp-${workspace.activeStationId}`),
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
        generateIdempotencyKey(`close-${workspace.activeStationId}`),
      );
      setShowClose(false);
      setDenoms(EMPTY_DENOMS);
      setFeedback('Clôture Z enregistrée.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur clôture Z');
    } finally {
      setBusy(false);
    }
  };

  const updateDenom = (key: keyof CashDenominationCount, delta: number) => {
    setDenoms((prev) => ({ ...prev, [key]: Math.max(0, (prev[key] ?? 0) + delta) }));
  };

  return (
    <div className="space-y-3 pt-2 pb-24">
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-4 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">Caisse · {activeStation?.name}</h2>
          <span className={`text-[10px] font-medium px-2 py-1 rounded-full ${
            openSession ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-500' : 'bg-rose-500/15 border border-rose-500/40 text-rose-500'
          }`}>
            {openSession ? 'Ouverte' : 'Fermée'}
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
        <MobileOpenRegisterCard floatInput={floatInput} isOnline={isOnline} onChangeFloat={setFloatInput} onOpen={handleOpen} />
      ) : (
        <>
          <MobileReadyTicketsSection tickets={readyTickets} queuedTicketIds={queuedTicketIds} onOpenCheckout={onOpenCheckout} />

          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-4 grid grid-cols-2 gap-2">
            <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0F17] p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">Encaissé ce jour</div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">{formatFCFA(openSession.totalCashInFCFA)}</div>
            </div>
            <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-slate-50 dark:bg-[#0B0F17] p-2.5">
              <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">Sorties ce jour</div>
              <div className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white">{formatFCFA(openSession.totalCashOutFCFA)}</div>
            </div>
          </motion.div>

          <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="px-4 grid grid-cols-2 gap-2">
            {([
              { id: 'ACTIVE', label: 'Encaissement', icon: Clock },
              { id: 'HISTORY', label: 'Historique', icon: History },
            ] as const).map(({ id, label, icon: Icon }) => (
              <motion.button
                key={id}
                whileTap={BUTTON_TAP}
                type="button"
                onClick={() => setView(id)}
                className={`min-h-[44px] rounded-xl border-2 px-3 py-2 text-[10px] font-medium transition-colors cursor-pointer ${
                  view === id
                    ? 'bg-cyan-500/10 border-cyan-500 text-cyan-600 dark:text-cyan-400'
                    : 'bg-slate-50 dark:bg-[#0B0F17] border-slate-200/60 dark:border-white/[0.06] text-slate-600 dark:text-slate-300'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="mt-0.5">{label}</span>
              </motion.button>
            ))}
          </motion.div>

          {view === 'ACTIVE' ? (
            <>
              <MobileExpenseFormCard
                expCategory={expCategory} expDesc={expDesc} expAmount={expAmount} isOnline={isOnline}
                onCategoryChange={setExpCategory} onDescChange={setExpDesc} onAmountChange={setExpAmount} onSubmit={handleExpense}
              />
              <MobileCashCountingCard
                denoms={denoms} counted={counted} expected={expected}
                onUpdateDenom={updateDenom} onResetDenoms={() => setDenoms(EMPTY_DENOMS)} onOpenClose={() => setShowClose(true)}
              />
            </>
          ) : (
            <MobileLedgerHistoryCard entries={workspace.cashLedger} />
          )}
        </>
      )}

      {showClose && (
        <MobileCloseDialog
          counted={counted} expected={expected} busy={busy} isOnline={isOnline}
          onCancel={() => setShowClose(false)} onConfirm={handleClose}
        />
      )}
      {feedback && (
        <div className="mx-4 rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-600 dark:text-emerald-400 font-medium">{feedback}</div>
      )}
      {errorMsg && (
        <div className="mx-4 rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-500 font-medium">{errorMsg}</div>
      )}
    </div>
  );
}
