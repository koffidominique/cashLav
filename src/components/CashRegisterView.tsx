import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Banknote, CalendarRange, History, PlusCircle, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { SPRING_SNAPPY } from '../lib/motion.ts';
import { CashClosuresHistoryPanel } from './CashClosuresHistoryPanel.tsx';
import type { CashRegisterViewProps } from './cashRegisterContract.ts';
import { CashExpenseSidebar, CashPaidReceiptsTable } from '../features/cash/components/CashExpenseAndReceiptsPanels.tsx';
import { CashLedgerSection } from '../features/cash/components/CashLedgerSection.tsx';
import { CashSessionSection } from '../features/cash/components/CashSessionSection.tsx';
import { useCashRegisterController } from '../features/cash/hooks/useCashRegisterController.ts';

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
  onOpenNewTicket,
}) => {
  const isOnline = useOnlineStatus();
  const c = useCashRegisterController(
    { workspace, actorRole, onOpenRegister, onAddExpense, onRefund, onCloseRegister },
    isOnline,
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Mode caisse espèces"
          className="inline-flex flex-wrap items-center gap-1 rounded-xl bg-white dark:bg-[#131A26] erp-surface p-1"
        >
          <button
            type="button" role="tab" aria-selected={c.cashSubTab === 'ACTIVE'}
            onClick={() => c.setCashSubTab('ACTIVE')}
            className={`relative min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              c.cashSubTab === 'ACTIVE' ? 'text-slate-950' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {c.cashSubTab === 'ACTIVE' && (
              <motion.span layoutId="cash-subtab-pill" transition={SPRING_SNAPPY} className="absolute inset-0 rounded-lg bg-cyan-500 shadow-[0_6px_16px_-4px_rgba(6,182,212,0.5)]" />
            )}
            <Banknote className="relative z-10 w-4 h-4 shrink-0" />
            <span className="relative z-10">Caisse active & Grand livre</span>
          </button>

          <button
            type="button" role="tab" aria-selected={c.cashSubTab === 'HISTORY'}
            onClick={() => c.setCashSubTab('HISTORY')}
            className={`relative min-h-[40px] px-4 rounded-lg text-xs font-semibold transition-colors inline-flex items-center gap-2 cursor-pointer whitespace-nowrap ${
              c.cashSubTab === 'HISTORY' ? 'text-slate-950' : 'text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {c.cashSubTab === 'HISTORY' && (
              <motion.span layoutId="cash-subtab-pill" transition={SPRING_SNAPPY} className="absolute inset-0 rounded-lg bg-cyan-500 shadow-[0_6px_16px_-4px_rgba(6,182,212,0.5)]" />
            )}
            <History className="relative z-10 w-4 h-4 shrink-0" />
            <span className="relative z-10">Historique & Clôtures passées ({c.archivedCount})</span>
          </button>
        </div>

        <div className="text-xs text-slate-500 dark:text-slate-400 inline-flex items-center gap-1.5">
          <CalendarRange className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
          <span>Audit journalier par date & récapitulatif gérant FCFA</span>
        </div>
      </div>

      {c.cashSubTab === 'HISTORY' ? (
        <CashClosuresHistoryPanel workspace={workspace} sessionCtx={sessionCtx} actorRole={actorRole} onOpenReceipt={onOpenReceipt} />
      ) : (
        <div className="space-y-6">
          <div className="flex justify-end">
            <button
              type="button" onClick={onOpenNewTicket}
              className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-cyan-500 hover:bg-cyan-600 text-white text-sm font-semibold transition-all shadow-[0_6px_16px_-4px_rgba(6,182,212,0.5)]"
            >
              <PlusCircle className="w-5 h-5 shrink-0" />
              Nouveau Ticket de Lavage
            </button>
          </div>

          {!isOnline && (
            <div className="rounded-xl bg-amber-500/15 border border-amber-500/35 px-4 py-3 text-xs font-medium text-amber-500 flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0" />
              <span>Mode hors-ligne : la consultation du grand livre reste disponible, mais toute opération de caisse est bloquée pour garantir l’intégrité financière.</span>
            </div>
          )}

          <AnimatePresence>
            {c.feedback && (
              <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs font-medium text-emerald-500">
                {c.feedback}
              </motion.div>
            )}
          </AnimatePresence>

          <AnimatePresence>
            {c.errorMsg && (
              <motion.div initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs font-medium text-rose-500">
                {c.errorMsg}
              </motion.div>
            )}
          </AnimatePresence>

          <CashSessionSection
            workspace={workspace} openSession={c.openSession} activeStation={c.activeStation}
            isOnline={isOnline} busy={c.busy} floatInput={c.floatInput} showCloseBox={c.showCloseBox}
            denoms={c.denoms} countedFromDenoms={c.countedFromDenoms}
            onFloatChange={c.setFloatInput} onToggleCloseBox={() => c.setShowCloseBox(!c.showCloseBox)}
            onUpdateDenom={c.updateDenom} onStepDenom={c.stepDenom} onResetDenoms={c.resetDenoms}
            onOpen={c.handleOpen} onClose={c.handleClose} onOpenReceipt={onOpenReceipt}
          />

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <CashLedgerSection
              workspace={workspace} openSession={c.openSession} readyTickets={c.readyTickets}
              queuedTicketIds={queuedTicketIds} canAuthorizeRefund={c.canAuthorizeRefund}
              refundedByParent={c.refundedByParent} refundTarget={c.refundTarget}
              refundAmount={c.refundAmount} refundReason={c.refundReason}
              isOnline={isOnline} busy={c.busy}
              onOpenCheckout={onOpenCheckout} onOpenReceipt={onOpenReceipt}
              onStartRefund={(entry, remaining) => { c.setRefundTarget(entry); c.setRefundAmount(remaining); c.setRefundReason(''); }}
              onCancelRefund={() => c.setRefundTarget(null)}
              onRefundAmountChange={c.setRefundAmount} onRefundReasonChange={c.setRefundReason}
              onRefundSubmit={c.handleRefundSubmit}
            />
            <CashExpenseSidebar
              workspace={workspace} openSession={c.openSession} archivedCount={c.archivedCount}
              expCategory={c.expCategory} expDesc={c.expDesc} expAmount={c.expAmount} expWasherId={c.expWasherId}
              isOnline={isOnline} busy={c.busy}
              onCategoryChange={c.setExpCategory} onDescChange={c.setExpDesc}
              onAmountChange={c.setExpAmount} onWasherChange={c.setExpWasherId}
              onSubmit={c.handleExpense} onShowHistory={() => c.setCashSubTab('HISTORY')}
              onOpenReceipt={onOpenReceipt}
            />
          </div>

          <CashPaidReceiptsTable
            workspace={workspace} paidTickets={c.paidTickets} receiptQuery={c.receiptQuery}
            onQueryChange={c.setReceiptQuery} onOpenReceipt={onOpenReceipt}
          />
        </div>
      )}
    </div>
  );
};
