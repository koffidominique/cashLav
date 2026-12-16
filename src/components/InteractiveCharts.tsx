import React, { useState } from 'react';
import { motion } from 'framer-motion';
import { Building2 } from 'lucide-react';
import {
  CARD_HOVER_LIFT,
  EASE_OUT_EXPO,
  SPRING_SNAPPY,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import {
  formatFCFA,
  type AnalyticsOverview,
  type VehicleCategory,
} from '../types/erp.ts';
import { DailyRevenueChart } from './DailyRevenueChart.tsx';

interface InteractiveChartsProps {
  analytics: AnalyticsOverview;
  period: 'today' | '7d' | '30d';
  onPeriodChange: (p: 'today' | '7d' | '30d') => void;
  scope: 'station' | 'ALL';
  onScopeChange: (s: 'station' | 'ALL') => void;
  allowCrossStation: boolean;
  onSelectStationFromCompare?: (stationId: string) => void;
}

const CATEGORY_COLORS: Record<VehicleCategory, string> = {
  SUV_4X4: '#06B6D4',
  BERLINE: '#38BDF8',
  PICKUP: '#10B981',
  MINICAR: '#F59E0B',
  MOTO: '#94A3B8',
};

export const InteractiveCharts: React.FC<InteractiveChartsProps> = ({
  analytics,
  period,
  onPeriodChange,
  scope,
  onScopeChange,
  allowCrossStation,
  onSelectStationFromCompare,
}) => {
  const [hoveredCat, setHoveredCat] = useState<VehicleCategory | null>(null);

  const radius = 56;
  const circumference = 2 * Math.PI * radius;
  let offset = 0;
  const donutSegments = analytics.categoryMix
    .filter((i) => i.revenueFCFA > 0)
    .map((item) => {
      const ratio =
        analytics.kpis.generatedRevenueFCFA > 0
          ? item.revenueFCFA / analytics.kpis.generatedRevenueFCFA
          : 0;
      const dash = ratio * circumference;
      const seg = {
        ...item,
        color: CATEGORY_COLORS[item.category],
        dashArray: `${dash} ${circumference - dash}`,
        dashOffset: -offset,
      };
      offset += dash;
      return seg;
    });

  const highlightedCategory = hoveredCat
    ? analytics.categoryMix.find((i) => i.category === hoveredCat)
    : null;

  const maxStationCash = Math.max(
    1000,
    ...analytics.stationComparison.map((s) => s.cashInFCFA)
  );
  const maxWasherRev = Math.max(
    1000,
    ...analytics.washerLeaderboard.map((w) => w.generatedRevenueFCFA)
  );

  return (
    <div className="space-y-5">
      {/* Scope & Period Segmented Controls with Framer Motion layoutId */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub">
          <button
            type="button"
            onClick={() => onScopeChange('station')}
            className={`relative min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              scope === 'station'
                ? 'text-cyan-600 dark:text-cyan-300'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {scope === 'station' && (
              <motion.span
                layoutId="scope-pill"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-lg bg-cyan-500/15 border border-cyan-500/35 shadow-[0_4px_12px_-4px_rgba(6,182,212,0.45)]"
              />
            )}
            <span className="relative z-10">Station active</span>
          </button>
          <button
            type="button"
            disabled={!allowCrossStation}
            onClick={() => onScopeChange('ALL')}
            title={
              allowCrossStation
                ? 'Comparer toutes les stations de l’entreprise'
                : 'Disponible avec l’offre Business ou Enterprise'
            }
            className={`relative min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              !allowCrossStation
                ? 'opacity-45 cursor-not-allowed text-slate-400'
                : scope === 'ALL'
                  ? 'text-cyan-600 dark:text-cyan-300 cursor-pointer'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white cursor-pointer'
            }`}
          >
            {scope === 'ALL' && allowCrossStation && (
              <motion.span
                layoutId="scope-pill"
                transition={SPRING_SNAPPY}
                className="absolute inset-0 rounded-lg bg-cyan-500/15 border border-cyan-500/35 shadow-[0_4px_12px_-4px_rgba(6,182,212,0.45)]"
              />
            )}
            <span className="relative z-10">
              Comparatif {analytics.stationComparison.length} stations
            </span>
          </button>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub">
          {(['today', '7d', '30d'] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                onPeriodChange(p);
              }}
              className={`relative min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                period === p
                  ? 'text-white'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {period === p && (
                <motion.span
                  layoutId="period-pill"
                  transition={SPRING_SNAPPY}
                  className="absolute inset-0 rounded-lg bg-slate-900 dark:bg-[#1E293B] border border-white/15 shadow-[0_4px_12px_-4px_rgba(0,0,0,0.6)]"
                />
              )}
              <span className="relative z-10">
                {p === 'today' ? 'Aujourd’hui' : p === '7d' ? '7 jours' : '30 jours'}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Recharts Daily Revenue Evolution + Category Donut */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        <DailyRevenueChart analytics={analytics} period={period} scope={scope} />

        {/* Donut */}
        <motion.section
          whileHover={{ y: -2, transition: { duration: 0.18 } }}
          className="xl:col-span-4 rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5 sm:p-6 flex flex-col justify-between"
        >
          <div>
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              Mix gabarits validés
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Chiffre d’affaires généré par catégorie
            </p>
          </div>

          <div className="my-5 flex items-center justify-center">
            <div className="relative w-40 h-40">
              <svg viewBox="0 0 150 150" className="w-full h-full -rotate-90">
                <circle
                  cx="75"
                  cy="75"
                  r={radius}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="16"
                  className="text-slate-100 dark:text-white/[0.06]"
                />
                {donutSegments.map((seg) => {
                  const isHovered = hoveredCat === seg.category;
                  return (
                    <circle
                      key={seg.category}
                      cx="75"
                      cy="75"
                      r={radius}
                      fill="none"
                      stroke={seg.color}
                      strokeWidth={isHovered ? 20 : 16}
                      strokeDasharray={seg.dashArray}
                      strokeDashoffset={seg.dashOffset}
                      onMouseEnter={() => setHoveredCat(seg.category)}
                      onMouseLeave={() => setHoveredCat(null)}
                      className="transition-all duration-150 cursor-pointer"
                    />
                  );
                })}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center pointer-events-none px-3">
                <span className="text-[11px] text-slate-500 dark:text-slate-400 truncate max-w-full">
                  {highlightedCategory ? highlightedCategory.label : 'CA généré'}
                </span>
                <span className="text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
                  {highlightedCategory
                    ? `${highlightedCategory.sharePercent}%`
                    : formatFCFA(analytics.kpis.generatedRevenueFCFA)}
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-1.5">
            {analytics.categoryMix.slice(0, 4).map((item) => (
              <motion.button
                key={item.category}
                type="button"
                whileHover={{ x: 3 }}
                onMouseEnter={() => setHoveredCat(item.category)}
                onMouseLeave={() => setHoveredCat(null)}
                className="w-full flex items-center justify-between text-xs py-1.5 rounded-lg hover:bg-slate-50 dark:hover:bg-white/[0.04] px-2 transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-2 text-slate-700 dark:text-slate-200 truncate">
                  <span
                    className="w-2.5 h-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: CATEGORY_COLORS[item.category] }}
                  />
                  <span className="truncate">{item.label}</span>
                </span>
                <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400 shrink-0">
                  {item.count} · {formatFCFA(item.revenueFCFA)}
                </span>
              </motion.button>
            ))}
          </div>
        </motion.section>
      </div>

      {/* Multi-Station Comparison Table */}
      {allowCrossStation && analytics.stationComparison.length > 1 && (
        <motion.section
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0, transition: { duration: 0.28, ease: EASE_OUT_EXPO } }}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div className="flex items-center gap-2.5">
              <Building2 className="w-4 h-4 text-cyan-500" />
              <div>
                <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                  Comparatif inter-stations ({analytics.stationComparison.length} sites)
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Chaque station conserve sa caisse, ses équipes et ses stocks séparés · Cliquez un site pour y basculer
                </p>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead>
                <tr className="border-b border-slate-100 dark:border-white/[0.08] text-xs text-slate-500 dark:text-slate-400">
                  <th className="py-3 pr-4 font-medium">Station</th>
                  <th className="py-3 px-3 font-medium">Baies</th>
                  <th className="py-3 px-3 text-right font-medium">Lavages</th>
                  <th className="py-3 px-3 text-right font-medium">Encaissé</th>
                  <th className="py-3 px-3 text-right font-medium">Dépenses / Remb.</th>
                  <th className="py-3 px-3 text-right font-medium">Résultat net</th>
                  <th className="py-3 pl-3 text-right font-medium">Tiroir caisse</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
                {analytics.stationComparison.map((st, idx) => {
                  const pct = Math.max(4, Math.round((st.cashInFCFA / maxStationCash) * 100));
                  return (
                    <tr
                      key={st.stationId}
                      onClick={() => onSelectStationFromCompare?.(st.stationId)}
                      className="hover:bg-slate-50 dark:hover:bg-white/[0.04] cursor-pointer transition-colors"
                    >
                      <td className="py-3 pr-4">
                        <div className="font-medium text-slate-900 dark:text-white">{st.stationName}</div>
                        <div className="text-xs text-slate-500 dark:text-slate-400">{st.commune}</div>
                        <div className="mt-1.5 h-1.5 w-32 rounded-full bg-slate-100 dark:bg-white/[0.06] overflow-hidden">
                          <motion.div
                            initial={{ scaleX: 0 }}
                            animate={{ scaleX: pct / 100 }}
                            transition={{ duration: 0.45, delay: idx * 0.05, ease: EASE_OUT_EXPO }}
                            style={{ transformOrigin: 'left' }}
                            className="h-full w-full rounded-full bg-cyan-500"
                          />
                        </div>
                      </td>
                      <td className="py-3 px-3 font-mono tabular-nums text-xs text-slate-600 dark:text-slate-300">
                        {st.activeBays}/{st.totalBays} occ.
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-slate-900 dark:text-white">
                        {st.washCount}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-emerald-500 font-medium">
                        {formatFCFA(st.cashInFCFA)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums text-rose-500">
                        -{formatFCFA(st.expensesFCFA + st.refundsFCFA)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {formatFCFA(st.netCashFCFA)}
                      </td>
                      <td className="py-3 pl-3 text-right font-mono tabular-nums text-xs text-cyan-600 dark:text-cyan-400">
                        {st.drawerBalanceFCFA !== null ? formatFCFA(st.drawerBalanceFCFA) : 'Fermée'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </motion.section>
      )}

      {/* Washer Performance */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6">
        <div className="mb-4">
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Commissions & rendement laveurs
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Calculé côté serveur à partir des prestations encaissées et avances enregistrées
          </p>
        </div>

        <motion.div
          variants={STAGGER_CONTAINER}
          initial="hidden"
          animate="visible"
          className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          {analytics.washerLeaderboard.slice(0, 8).map((w, idx) => {
            const pct = Math.max(6, Math.round((w.generatedRevenueFCFA / maxWasherRev) * 100));
            return (
              <motion.div
                key={w.washerId}
                variants={STAGGER_ITEM}
                whileHover={CARD_HOVER_LIFT}
                className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-slate-900 dark:text-white truncate">
                    {w.fullName}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-cyan-600 dark:text-cyan-400 shrink-0">
                    {w.washCount} véh.
                  </span>
                </div>
                {w.stationName && (
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                    {w.stationName}
                  </div>
                )}
                <div className="mt-2.5 h-2 w-full rounded-full bg-slate-200 dark:bg-white/[0.06] overflow-hidden">
                  <motion.div
                    initial={{ scaleX: 0 }}
                    animate={{ scaleX: pct / 100 }}
                    transition={{ duration: 0.45, delay: idx * 0.04, ease: EASE_OUT_EXPO }}
                    style={{ transformOrigin: 'left' }}
                    className="h-full w-full rounded-full bg-cyan-500"
                  />
                </div>
                <div className="mt-2.5 flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                  <span>CA: {formatFCFA(w.generatedRevenueFCFA)}</span>
                  <span className="text-emerald-500">Net: {formatFCFA(w.netPayableFCFA)}</span>
                </div>
              </motion.div>
            );
          })}
        </motion.div>
      </section>
    </div>
  );
};
