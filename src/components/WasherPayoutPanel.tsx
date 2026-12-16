import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { jsPDF } from 'jspdf';
import { Banknote, Calculator, CheckCircle2, Coins, FileDown, ShieldCheck, WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import { generateIdempotencyKey } from '../lib/api.ts';
import {
  aggregateBreakdowns,
  breakdownFCFA,
  formatBreakdownCompact,
  roundAmountFCFA,
  type RoundingMode,
  type RoundingStepFCFA,
} from '../lib/cfaRounding.ts';
import { BUTTON_HOVER, BUTTON_TAP, EASE_OUT_EXPO, SPRING_SNAPPY } from '../lib/motion.ts';
import { formatFCFAPrint } from '../lib/receiptExport.ts';
import { formatFCFA, type WasherStatus, type WorkspaceSnapshot } from '../types/erp.ts';

export interface WasherRowStats {
  id: string;
  fullName: string;
  phone: string;
  specialty: string;
  status: WasherStatus;
  washCount: number;
  generatedRevenueFCFA: number;
  totalCommission: number;
  advances: number;
  netDue: number;
}

type SplitStrategy = 'EQUAL' | 'WASH_COUNT' | 'REVENUE';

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

const ROUNDING_STEPS: RoundingStepFCFA[] = [50, 100, 250, 500];
const TIP_PRESETS = [2000, 5000, 10000, 15000];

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

  const allocationRows = useMemo(() => {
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
      const roundingDelta = roundedTotal - rawTotal;
      const breakdown = breakdownFCFA(roundedTotal);

      // Split rounded payout cleanly between commission settlement and tip share
      const commissionSettled = includeCommissions
        ? Math.min(commissionDue, roundedTotal)
        : 0;
      const tipSettled = Math.max(0, roundedTotal - commissionSettled);

      return {
        ...r,
        commissionDue,
        rawTipShare,
        rawTotal,
        roundedTotal,
        roundingDelta,
        commissionSettled,
        tipSettled,
        breakdown,
      };
    });
  }, [
    rows,
    effectiveSelectedIds,
    splitStrategy,
    tipPoolFCFA,
    includeCommissions,
    roundingStep,
    roundingMode,
  ]);

  const totals = useMemo(() => {
    const rawTotalSum = allocationRows.reduce((s, r) => s + r.rawTotal, 0);
    const roundedTotalSum = allocationRows.reduce((s, r) => s + r.roundedTotal, 0);
    const totalCommissions = allocationRows.reduce((s, r) => s + r.commissionSettled, 0);
    const totalTips = allocationRows.reduce((s, r) => s + r.tipSettled, 0);
    const drawerDebit = allocationRows.reduce(
      (s, r) => s + r.commissionSettled + (tipsFromDrawer ? r.tipSettled : 0),
      0
    );
    const aggregatedBreakdown = aggregateBreakdowns(allocationRows.map((r) => r.breakdown));

    return {
      rawTotalSum,
      roundedTotalSum,
      roundingVariance: roundedTotalSum - rawTotalSum,
      totalCommissions,
      totalTips,
      drawerDebit,
      aggregatedBreakdown,
    };
  }, [allocationRows, tipsFromDrawer]);

  const handleExportPDF = () => {
    if (allocationRows.length === 0) return;
    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const safe = (str: string) =>
      str
        .replace(/[\u202F\u00A0]/g, ' ')
        .replace(/[’‘]/g, "'")
        .replace(/[—–]/g, '-');

    doc.setFillColor(11, 15, 23);
    doc.rect(0, 0, 210, 34, 'F');
    doc.setFillColor(16, 185, 129);
    doc.rect(0, 32.5, 210, 1.5, 'F');

    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.text(safe('BORDEREAU FIN DE SERVICE - POURBOIRES & COMMISSIONS'), 14, 15);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(148, 163, 184);
    doc.text(
      safe(
        `${workspace.tenant.name} | ${activeStation?.name ?? 'Station'} | ${new Date().toLocaleString('fr-FR')}`
      ),
      14,
      24
    );

    let y = 46;
    doc.setTextColor(15, 23, 42);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.text(
      safe(
        `Regle: ${splitStrategy === 'EQUAL' ? 'Equitable' : splitStrategy === 'WASH_COUNT' ? 'Prorata lavages' : 'Prorata CA'} | Arrondi: ${roundingStep} FCFA | Total remis: ${formatFCFAPrint(totals.roundedTotalSum)}`
      ),
      14,
      y
    );

    y += 10;
    doc.setFillColor(241, 245, 249);
    doc.rect(14, y, 182, 9, 'F');
    doc.setFontSize(8.5);
    doc.text('LAVEUR', 17, y + 6);
    doc.text('COMM. DUE', 80, y + 6, { align: 'right' });
    doc.text('POURBOIRE', 108, y + 6, { align: 'right' });
    doc.text('ARRONDI', 132, y + 6, { align: 'right' });
    doc.text('NET ESPEC.', 162, y + 6, { align: 'right' });
    doc.text('EMARGEMENT', 193, y + 6, { align: 'right' });

    y += 15;
    for (const r of allocationRows) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      doc.text(safe(r.fullName), 17, y);
      doc.setFont('courier', 'normal');
      doc.setFontSize(8.5);
      doc.text(formatFCFAPrint(r.commissionDue).replace(' FCFA', ''), 80, y, { align: 'right' });
      doc.text(formatFCFAPrint(r.rawTipShare).replace(' FCFA', ''), 108, y, { align: 'right' });
      doc.text(`${r.roundingDelta >= 0 ? '+' : ''}${r.roundingDelta}`, 132, y, { align: 'right' });
      doc.setFont('courier', 'bold');
      doc.text(formatFCFAPrint(r.roundedTotal), 162, y, { align: 'right' });
      doc.setFont('helvetica', 'normal');
      doc.text('___________', 193, y, { align: 'right' });

      y += 5;
      doc.setFont('courier', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(100, 116, 139);
      doc.text(safe(`Coupures: ${formatBreakdownCompact(r.breakdown)}`), 17, y);
      doc.setTextColor(15, 23, 42);
      y += 7;
      doc.setDrawColor(226, 232, 240);
      doc.line(14, y - 3, 196, y - 3);
    }

    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.text('BILLETAGE TOTAL A PREPARER :', 14, y);
    y += 6;
    doc.setFont('courier', 'normal');
    doc.setFontSize(9);
    doc.text(safe(formatBreakdownCompact(totals.aggregatedBreakdown)), 14, y, { maxWidth: 182 });

    const filename = `Repartition-Laveurs-${activeStation?.code ?? 'ST'}-${new Date().toISOString().slice(0, 10)}.pdf`;
    doc.save(filename);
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
        {
          payouts,
          note: `Répartition ${splitStrategy} · Arrondi ${roundingStep} FCFA`,
        },
        generateIdempotencyKey(`wpayout-${workspace.activeStationId}`)
      );
      setFeedback(
        `${payouts.length} versement(s) validé(s) au grand livre pour ${formatFCFA(totals.drawerDebit)}.`
      );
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

      {/* Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Tip Pool Input & Quick Presets */}
        <div className="lg:col-span-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 space-y-3">
          <label className="block text-xs font-medium text-slate-600 dark:text-slate-300">
            Cagnotte pourboires à répartir (FCFA)
          </label>
          <input
            type="number"
            min={0}
            step={500}
            value={tipPoolFCFA}
            onChange={(e) => setTipPoolFCFA(Math.max(0, Math.round(Number(e.target.value) || 0)))}
            className="w-full min-h-[44px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3.5 text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
          />
          <div className="grid grid-cols-4 gap-1.5">
            {TIP_PRESETS.map((amt) => (
              <motion.button
                key={amt}
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={() => setTipPoolFCFA(amt)}
                className={`min-h-[34px] rounded-lg text-[11px] font-mono tabular-nums font-medium border cursor-pointer ${
                  tipPoolFCFA === amt
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-500'
                    : 'bg-white dark:bg-[#131A26] erp-surface-sub text-slate-600 dark:text-slate-300'
                }`}
              >
                {amt / 1000}k
              </motion.button>
            ))}
          </div>
        </div>

        {/* Distribution Rule & Switches */}
        <div className="lg:col-span-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 space-y-3">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-300">
            Règle de partage des pourboires
          </div>
          <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub">
            {(
              [
                { id: 'EQUAL', label: 'Équitable' },
                { id: 'WASH_COUNT', label: 'Lavages' },
                { id: 'REVENUE', label: 'CA généré' },
              ] as const
            ).map((opt) => {
              const active = splitStrategy === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSplitStrategy(opt.id)}
                  className={`relative min-h-[34px] rounded-lg text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'text-cyan-700 dark:text-cyan-300'
                      : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="payout-strategy-pill"
                      transition={SPRING_SNAPPY}
                      className="absolute inset-0 rounded-lg bg-cyan-500/15 border border-cyan-500/35"
                    />
                  )}
                  <span className="relative z-10">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <div className="space-y-2 pt-1">
            <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <span>Inclure commissions nettes dues</span>
              <input
                type="checkbox"
                checked={includeCommissions}
                onChange={(e) => setIncludeCommissions(e.target.checked)}
                className="w-4 h-4 accent-emerald-500 rounded cursor-pointer"
              />
            </label>
            <label className="flex items-center justify-between gap-2 text-xs text-slate-700 dark:text-slate-200 cursor-pointer">
              <span>Décaisser les pourboires du tiroir</span>
              <input
                type="checkbox"
                checked={tipsFromDrawer}
                onChange={(e) => setTipsFromDrawer(e.target.checked)}
                className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
              />
            </label>
          </div>
        </div>

        {/* CFA Denomination Rounding */}
        <div className="lg:col-span-4 rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
              Arrondi coupures FCFA
            </span>
            <Calculator className="w-3.5 h-3.5 text-cyan-500" />
          </div>

          <div className="grid grid-cols-4 gap-1.5">
            {ROUNDING_STEPS.map((step) => (
              <motion.button
                key={step}
                whileTap={{ scale: 0.95 }}
                type="button"
                onClick={() => setRoundingStep(step)}
                className={`min-h-[36px] rounded-lg text-[11px] font-mono tabular-nums font-semibold border cursor-pointer ${
                  roundingStep === step
                    ? 'bg-cyan-500/15 border-cyan-500 text-cyan-600 dark:text-cyan-300'
                    : 'bg-white dark:bg-[#131A26] erp-surface-sub text-slate-600 dark:text-slate-300'
                }`}
              >
                {step} F
              </motion.button>
            ))}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {(
              [
                { id: 'nearest', label: 'Proche' },
                { id: 'up', label: 'Supérieur' },
                { id: 'down', label: 'Inférieur' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setRoundingMode(m.id)}
                className={`min-h-[34px] rounded-lg text-[11px] font-medium border cursor-pointer ${
                  roundingMode === m.id
                    ? 'bg-slate-900 dark:bg-[#1E293B] border-white/15 text-white'
                    : 'bg-white dark:bg-[#131A26] erp-surface-sub text-slate-500 dark:text-slate-400'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Washer Selection & Allocation Breakdown Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
              <th className="py-2.5 pr-3 font-medium">Présent</th>
              <th className="py-2.5 pr-3 font-medium">Laveur</th>
              <th className="py-2.5 px-3 text-right font-medium">Comm. nette</th>
              <th className="py-2.5 px-3 text-right font-medium">Pourboire brut</th>
              <th className="py-2.5 px-3 text-right font-medium">Arrondi</th>
              <th className="py-2.5 px-3 text-right font-medium">Net à remettre</th>
              <th className="py-2.5 pl-3 font-medium">Billets & pièces FCFA</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-white/[0.05]">
            {rows.map((w) => {
              const checked = effectiveSelectedIds.includes(w.id);
              const alloc = allocationRows.find((a) => a.id === w.id);
              return (
                <tr
                  key={w.id}
                  className={`transition-colors ${
                    checked
                      ? 'hover:bg-slate-50/70 dark:hover:bg-white/[0.02]'
                      : 'opacity-45'
                  }`}
                >
                  <td className="py-3 pr-3">
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleWasher(w.id)}
                      aria-label={`Inclure ${w.fullName}`}
                      className="w-4 h-4 accent-cyan-500 rounded cursor-pointer"
                    />
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-slate-900 dark:text-white">{w.fullName}</div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                      {w.washCount} lav. · {formatFCFA(w.generatedRevenueFCFA)}
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-200 whitespace-nowrap">
                    {alloc ? formatFCFA(alloc.commissionDue) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-cyan-600 dark:text-cyan-400 whitespace-nowrap">
                    {alloc ? formatFCFA(alloc.rawTipShare) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                    {alloc ? (
                      <span
                        className={
                          alloc.roundingDelta > 0
                            ? 'text-emerald-500'
                            : alloc.roundingDelta < 0
                              ? 'text-amber-500'
                              : 'text-slate-400'
                        }
                      >
                        {alloc.roundingDelta > 0 ? `+${alloc.roundingDelta}` : alloc.roundingDelta} F
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-bold text-emerald-500 whitespace-nowrap">
                    {alloc ? formatFCFA(alloc.roundedTotal) : '0 FCFA'}
                  </td>
                  <td className="py-3 pl-3 font-mono text-[11px] text-slate-600 dark:text-slate-300">
                    {alloc ? formatBreakdownCompact(alloc.breakdown) : '—'}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Aggregated Cash Breakdown & Ledger Commit */}
      <div className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
            <span className="text-slate-600 dark:text-slate-300">
              Total enveloppes :{' '}
              <strong className="font-mono tabular-nums text-slate-900 dark:text-white">
                {formatFCFA(totals.roundedTotalSum)}
              </strong>
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Sortie tiroir caisse : {formatFCFA(totals.drawerDebit)}
            </span>
            <span className="text-slate-500 dark:text-slate-400 font-mono tabular-nums">
              Écart d’arrondi : {totals.roundingVariance >= 0 ? '+' : ''}
              {totals.roundingVariance} FCFA
            </span>
          </div>
          <div className="text-xs text-cyan-600 dark:text-cyan-400 font-mono">
            Coupures à préparer : {formatBreakdownCompact(totals.aggregatedBreakdown)}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {!isOnline && (
            <span className="inline-flex items-center gap-1.5 text-[11px] text-amber-500 font-medium">
              <WifiOff className="w-3.5 h-3.5" /> Hors-ligne
            </span>
          )}
          <motion.button
            whileHover={BUTTON_HOVER}
            whileTap={BUTTON_TAP}
            type="button"
            disabled={submitting || !isOnline || !openSession || totals.drawerDebit <= 0}
            onClick={handleConfirmPayout}
            className="min-h-[44px] px-5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs sm:text-sm font-semibold erp-cta-emerald inline-flex items-center gap-2 cursor-pointer whitespace-nowrap"
          >
            {submitting ? (
              <span>Journalisation...</span>
            ) : (
              <>
                <Banknote className="w-4 h-4" />
                <span>Valider sortie caisse ({formatFCFA(totals.drawerDebit)})</span>
              </>
            )}
          </motion.button>
        </div>
      </div>

      {!openSession && (
        <div className="text-[11px] text-amber-500 flex items-center gap-1.5">
          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
          <span>Ouvrez la caisse espèces sur cette station pour comptabiliser la sortie dans le grand livre.</span>
        </div>
      )}
    </motion.section>
  );
};
