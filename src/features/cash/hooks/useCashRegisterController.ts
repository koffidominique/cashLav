import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { EMPTY_DENOMS, type CashRegisterViewProps } from '../../../components/cashRegisterContract.ts';
import { generateIdempotencyKey } from '../../../lib/api.ts';
import type { CashDenominationCount, CashLedgerEntry, ExpenseCategory } from '../../../types/erp.ts';
import { computeCountedFromDenoms } from '../utils/cashCalculations.ts';

export function useCashRegisterController(
  props: Pick<
    CashRegisterViewProps,
    'workspace' | 'actorRole' | 'onOpenRegister' | 'onAddExpense' | 'onRefund' | 'onCloseRegister'
  >,
  isOnline: boolean,
) {
  const { workspace, actorRole, onOpenRegister, onAddExpense, onRefund, onCloseRegister } = props;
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
          t.clientName.toLowerCase().includes(q),
      );
  }, [workspace.tickets, receiptQuery]);

  const canAuthorizeRefund =
    workspace.plan.entitlements.allowCompensatingRefunds &&
    (actorRole === 'TENANT_ADMIN' || actorRole === 'STATION_MANAGER' || actorRole === 'SUPERADMIN');

  const countedFromDenoms = useMemo(() => computeCountedFromDenoms(denoms), [denoms]);

  const refundedByParent = useMemo(() => {
    const map: Record<string, number> = {};
    for (const entry of workspace.cashLedger) {
      if (entry.entryType === 'REFUND_OUT' && entry.parentEntryId) {
        map[entry.parentEntryId] = (map[entry.parentEntryId] || 0) + entry.amountFCFA;
      }
    }
    return map;
  }, [workspace.cashLedger]);

  const handleOpen = async (e: FormEvent) => {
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

  const handleExpense = async (e: FormEvent) => {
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
        generateIdempotencyKey(`exp-${workspace.activeStationId}`),
      );
      setExpDesc('');
      setFeedback('Sortie de caisse enregistrée au grand livre.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur décaissement');
    } finally {
      setBusy(false);
    }
  };

  const handleClose = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onCloseRegister(
        { countedCashFCFA: countedFromDenoms, denominations: denoms },
        generateIdempotencyKey(`close-${workspace.activeStationId}`),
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

  const handleRefundSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!isOnline || !refundTarget || refundAmount <= 0 || !refundReason.trim()) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onRefund(
        { parentEntryId: refundTarget.id, amountFCFA: refundAmount, reason: refundReason.trim() },
        generateIdempotencyKey(`ref-${refundTarget.id}`),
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

  const stepDenom = (key: keyof CashDenominationCount, delta: number) => {
    setDenoms((prev) => ({ ...prev, [key]: Math.max(0, (prev[key] ?? 0) + delta) }));
  };

  return {
    openSession, activeStation, archivedCount,
    cashSubTab, setCashSubTab, floatInput, setFloatInput,
    showCloseBox, setShowCloseBox, denoms, resetDenoms: () => setDenoms(EMPTY_DENOMS),
    expCategory, setExpCategory, expDesc, setExpDesc, expAmount, setExpAmount,
    expWasherId, setExpWasherId,
    refundTarget, setRefundTarget, refundAmount, setRefundAmount, refundReason, setRefundReason,
    receiptQuery, setReceiptQuery,
    busy, feedback, errorMsg,
    readyTickets, paidTickets, canAuthorizeRefund, countedFromDenoms, refundedByParent,
    handleOpen, handleExpense, handleClose, handleRefundSubmit, updateDenom, stepDenom,
  };
}
