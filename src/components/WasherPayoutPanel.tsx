import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { CheckCircle2, Coins, FileDown } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey } from '../lib/api.ts';
import {
  aggregateBreakdowns,
  breakdownFCFA,
  roundAmountFCFA,
  type RoundingMode,
  type RoundingStepFCFA,
} from '../lib/cfaRounding.ts';
import { BUTTON_HOVER, BUTTON_TAP, EASE_OUT_EXPO } from '../lib/motion.ts';
import { formatFCFA, type WorkspaceSnapshot } from '../types/erp.ts';
import { WasherPayoutControls } from '../features/cash/components/WasherPayoutControls.tsx';
import { WasherPayoutTable } from '../features/cash/components/WasherPayoutTable.tsx';
import {
  exportWasherPayoutsPDF,
  type SplitStrategy,
  type WasherPayoutAllocation,
  type WasherRowStats,
} from '../features/cash/utils/washerPayoutPdf.ts';

export type { WasherRowStats };

interface WasherPayoutPanelProps {
  workspace: WorkspaceSnapshot;
  rows: WasherRowStats[];
  onRecordPayouts: (
    payload: {
      payouts: Array<{
        washerId: string;
        commissionSettledFCFA: number;
        tipFromDrawerFCFA: number;
        label?: string;
      }>;
      note?: string;
    },
    idempotencyKey: string
  ) => Promise<void>;
}

export const WasherPayoutPanel: React.FC<WasherPayoutPanelProps> = ({
  workspace,
  rows,
  onRecordPayouts,
}) => {
  const isOnline = useOnlineStatus();
  const openSession = workspace.cashSessions.find((s) => s.status === 'OUVERTE');
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);

  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    rows.filter((r) => r.status !== 'REPOS' || r.netDue > 0).map((r) => r.id)
  );
  const [tipPoolFCFA, setTipPoolFCFA] = useState<number>(5000);
  const [splitStrategy, setSplitStrategy] = useState<SplitStrategy>('EQUAL');
  const [includeCommissions, setIncludeCommissions] = useState<boolean>(true);
  const [tipsFromDrawer, setTipsFromDrawer] = useState<boolean>(false);
  const [roundingStep, setRoundingStep] = useState<RoundingStepFCFA>(100);
  const [roundingMode, setRoundingMode] = useState<RoundingMode>('nearest');

  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const effectiveSelectedIds = useMemo(() => {
    const validSet = new Set(rows.map((r) => r.id));
    return selectedIds.filter((id) => validSet.has(id));
  }, [rows, selectedIds]);

  const toggleWasher = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const allocationRows: WasherPayoutAllocation[] = useMemo(() => {
    const activeRows = rows.filter((r) => effectiveSelectedIds.includes(r.id));
    if (activeRows.length === 0) return [];

    const totalWeight =
      splitStrategy === 'WASH_COUNT'
        ? activeRows.reduce((s, r) => s + r.washCount, 0)
        : splitStrategy === 'REVENUE'
          ? activeRows.reduce((s, r) => s + r.generatedRevenueFCFA, 0)
          : activeRows.length;

    return activeRows.map((r) => {
      const weight =
        splitStrategy === 'WASH_COUNT'
          ? r.washCount
          : splitStrategy === 'REVENUE'
            ? r.generatedRevenueFCFA
            : 1;
      const shareRatio = totalWeight > 0 ? weight / totalWeight : 1 / activeRows.length;
      const rawTipShare = Math.round(tipPoolFCFA * shareRatio);
      const commissionDue = includeCommissions ? Math.max(0, r.netDue) : 0;
      const rawTotal = commissionDue + rawTipShare;
      const roundedTotal = roundAmountFCFA(rawTotal, roundingStep, roundingMode);
      const commissionSettled = includeCommissions ? Math.min(commissionDue, roundedTotal) : 0;

      return {
        ...r,
        commissionDue,
        rawTipShare,
        rawTotal,
        roundedTotal,
        roundingDelta: roundedTotal - rawTotal,
        commissionSettled,
        tipSettled: Math.max(0, roundedTotal - commissionSettled),
        breakdown: breakdownFCFA(roundedTotal),
      };
    });
  }, [rows, effectiveSelectedIds, splitStrategy, tipPoolFCFA, includeCommissions, roundingStep, roundingMode]);

  const totals = useMemo(() => {
    const rawTotalSum = allocationRows.reduce((s, r) => s + r.rawTotal, 0);
    const roundedTotalSum = allocationRows.reduce((s, r) => s + r.roundedTotal, 0);
    return {
      rawTotalSum,
      roundedTotalSum,
      roundingVariance: roundedTotalSum - rawTotalSum,
      totalCommissions: allocationRows.reduce((s, r) => s + r.commissionSettled, 0),
      totalTips: allocationRows.reduce((s, r) => s + r.tipSettled, 0),
      drawerDebit: allocationRows.reduce(
        (s, r) => s + r.commissionSettled + (tipsFromDrawer ? r.tipSettled : 0),
        0
      ),
      aggregatedBreakdown: aggregateBreakdowns(allocationRows.map((r) => r.breakdown)),
    };
  }, [allocationRows, tipsFromDrawer]);

  const handleExportPDF = () => {
    if (allocationRows.length === 0) return;
    const filename = exportWasherPayoutsPDF({
      tenantName: workspace.tenant.name,
      stationName: activeStation?.name ?? 'Station',
      stationCode: activeStation?.code ?? 'ST',
      splitStrategy,
      roundingStep,
      roundedTotalSum: totals.roundedTotalSum,
      aggregatedBreakdown: totals.aggregatedBreakdown,
      allocationRows,
    });
    setFeedback(`Bordereau PDF téléchargé : ${filename}`);
  };

  const handleConfirmPayout = async () => {
    if (!isOnline) {
      setErrorMsg('Connexion requise pour journaliser les versements au grand livre.');
      return;
    }
    if (!openSession) {
      setErrorMsg('Veuillez ouvrir la caisse espèces sur cette station avant de décaisser.');
      return;
    }
    if (totals.drawerDebit <= 0) {
      setErrorMsg('Aucun montant à décaisser du tiroir caisse (activez les commissions ou le décaissement des pourboires).');
      return;
    }

    setErrorMsg('');
    setFeedback('');
    setSubmitting(true);
    try {
      const payouts = allocationRows
        .map((r) => ({
          washerId: r.id,
          commissionSettledFCFA: r.commissionSettled,
          tipFromDrawerFCFA: tipsFromDrawer ? r.tipSettled : 0,
          label: `Fin de service — ${r.fullName} (Arrondi ${roundingStep} F)`,
        }))
        .filter((p) => p.commissionSettledFCFA > 0 || p.tipFromDrawerFCFA > 0);

      await onRecordPayouts(
        { payouts, note: `Répartition ${splitStrategy} · Arrondi ${roundingStep} FCFA` },
        generateIdempotencyKey(`wpayout-${workspace.activeStationId}`)
      );
      setFeedback(`${payouts.length} versement(s) validé(s) au grand livre pour ${formatFCFA(totals.drawerDebit)}.`);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur lors du versement');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.section
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT_EXPO } }}
      className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-500/35 flex items-center justify-center shrink-0">
            <Coins className="w-5 h-5 text-emerald-500" />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              Répartition fin de service · Pourboires & Commissions
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Calcul rapide avec arrondi automatique en billets et pièces FCFA ({activeStation?.name})
            </p>
          </div>
        </div>
        <motion.button
          whileHover={BUTTON_HOVER}
          whileTap={BUTTON_TAP}
          type="button"
          disabled={allocationRows.length === 0}
          onClick={handleExportPDF}
          className="min-h-[42px] px-4 rounded-xl erp-surface-sub disabled:opacity-45 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-2 cursor-pointer whitespace-nowrap self-start sm:self-auto"
        >
          <FileDown className="w-4 h-4 text-cyan-500" />
          <span>Bordereau PDF</span>
        </motion.button>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-500/12 border border-emerald-500/35 px-4 py-2.5 text-xs font-medium text-emerald-500 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-rose-500/12 border border-rose-500/35 px-4 py-2.5 text-xs font-medium text-rose-500">
          {errorMsg}
        </div>
      )}

      <WasherPayoutControls
        tipPoolFCFA={tipPoolFCFA}
        onChangeTipPool={setTipPoolFCFA}
        splitStrategy={splitStrategy}
        onChangeSplitStrategy={setSplitStrategy}
        includeCommissions={includeCommissions}
        onChangeIncludeCommissions={setIncludeCommissions}
        tipsFromDrawer={tipsFromDrawer}
        onChangeTipsFromDrawer={setTipsFromDrawer}
        roundingStep={roundingStep}
        onChangeRoundingStep={setRoundingStep}
        roundingMode={roundingMode}
        onChangeRoundingMode={setRoundingMode}
      />

      <WasherPayoutTable
        rows={rows}
        effectiveSelectedIds={effectiveSelectedIds}
        allocationRows={allocationRows}
        totals={totals}
        isOnline={isOnline}
        hasOpenSession={Boolean(openSession)}
        submitting={submitting}
        onToggleWasher={toggleWasher}
        onConfirmPayout={handleConfirmPayout}
      />
    </motion.section>
  );
};
