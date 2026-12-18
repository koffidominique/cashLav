import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Banknote, Car, ShieldCheck, TrendingUp } from 'lucide-react';
import {
  CARD_HOVER_LIFT,
  CARD_TAP,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import {
  formatFCFA,
  type AnalyticsOverview,
  type WashTicket,
  type WorkspaceSnapshot,
} from '../types/erp.ts';
import { InteractiveCharts } from './InteractiveCharts.tsx';
import { StationComparisonCard } from '../features/analytics/components/StationComparisonCard.tsx';
import { DashboardOperationsSection } from '../features/dashboard/components/DashboardOperationsSection.tsx';

interface DashboardViewProps {
  workspace: WorkspaceSnapshot;
  analytics: AnalyticsOverview | null;
  queuedTicketIds?: Set<string>;
  period: 'today' | '7d' | '30d';
  onPeriodChange: (p: 'today' | '7d' | '30d') => void;
  scope: 'station' | 'ALL';
  onScopeChange: (s: 'station' | 'ALL') => void;
  onSelectStation: (stationId: string) => void;
  onOpenNewTicket: () => void;
  onOpenCheckout: (ticket: WashTicket) => void;
  onNavigate: (tab: 'bays' | 'cash' | 'inventory') => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  workspace,
  analytics,
  queuedTicketIds,
  period,
  onPeriodChange,
  scope,
  onScopeChange,
  onSelectStation,
  onOpenNewTicket,
  onOpenCheckout,
  onNavigate,
}) => {
  const [nowMs, setNowMs] = useState(Date.now());

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const kpis = analytics?.kpis;

  return (
    <div className="space-y-6">
      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-4 sm:p-5"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Encaissements espèces</span>
            <TrendingUp className="w-4 h-4 text-cyan-500 shrink-0" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis ? formatFCFA(kpis.cashCollectedFCFA) : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Remb. -{formatFCFA(kpis?.refundedFCFA ?? 0)} · {kpis?.paidTicketsCount ?? 0} tickets
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-4 sm:p-5"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Résultat net caisse</span>
            <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis ? formatFCFA(kpis.netCashResultFCFA) : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            Dépenses -{formatFCFA(kpis?.expensesFCFA ?? 0)} · Marge est. {formatFCFA(kpis?.estimatedMarginFCFA ?? 0)}
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-4 sm:p-5"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Baies & file ({scope === 'ALL' ? 'Réseau' : 'Station'})</span>
            <Car className="w-4 h-4 text-amber-500 shrink-0" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis ? `${kpis.activeBaysCount} / ${kpis.totalBaysCount} baies` : '—'}
          </div>
          <div className="mt-1.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
            {kpis?.waitingQueueCount ?? 0} en attente · {kpis?.readyToPayCount ?? 0} à encaisser
          </div>
        </motion.div>

        <motion.button
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          whileTap={CARD_TAP}
          type="button"
          onClick={() => onNavigate('cash')}
          className="text-left rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-4 sm:p-5 cursor-pointer"
        >
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Tiroir théorique</span>
            <Banknote className="w-4 h-4 text-cyan-500 shrink-0" />
          </div>
          <div className="mt-2.5 text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis?.openDrawerTheoreticalFCFA !== null && kpis?.openDrawerTheoreticalFCFA !== undefined
              ? formatFCFA(kpis.openDrawerTheoreticalFCFA)
              : 'Fermée'}
          </div>
          <div className="mt-1.5 text-xs text-cyan-600 dark:text-cyan-400 font-medium">
            Grand livre irréversible · Voir caisse
          </div>
        </motion.button>
      </motion.div>

      {analytics && (
        <InteractiveCharts
          analytics={analytics}
          period={period}
          onPeriodChange={onPeriodChange}
          scope={scope}
          onScopeChange={onScopeChange}
          allowCrossStation={workspace.plan.entitlements.allowCrossStationAnalytics}
          onSelectStationFromCompare={(sid) => {
            onSelectStation(sid);
            onScopeChange('station');
          }}
        />
      )}

      {analytics && workspace.plan.entitlements.allowCrossStationAnalytics && (
        <StationComparisonCard
          stations={analytics.stationComparison}
          activeStationId={workspace.activeStationId}
          onSelectStation={(sid) => {
            onSelectStation(sid);
            onScopeChange('station');
          }}
        />
      )}

      <DashboardOperationsSection
        workspace={workspace}
        nowMs={nowMs}
        queuedTicketIds={queuedTicketIds}
        onOpenNewTicket={onOpenNewTicket}
        onOpenCheckout={onOpenCheckout}
        onNavigate={onNavigate}
      />
    </div>
  );
};
