import React, { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Area,
  Bar,
  CartesianGrid,
  ComposedChart,
  Line,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarDays } from 'lucide-react';
import { SPRING_SNAPPY } from '../lib/motion.ts';
import { formatFCFA, type AnalyticsOverview } from '../types/erp.ts';

type ChartViewMode = 'revenue' | 'cashflow' | 'volume';

interface DailyRevenueChartProps {
  analytics: AnalyticsOverview;
  period: 'today' | '7d' | '30d';
  scope: 'station' | 'ALL';
}

interface CustomTooltipPayloadItem {
  dataKey?: string;
  name?: string;
  value?: number;
  color?: string;
  payload?: AnalyticsOverview['dailyRevenueSeries'][number];
}

const DailyTooltip: React.FC<{
  active?: boolean;
  payload?: CustomTooltipPayloadItem[];
}> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const outflows = row.expensesFCFA + row.refundsFCFA;

  return (
    <div className="rounded-xl bg-white/95 dark:bg-[#0B0F17]/95 backdrop-blur-md erp-modal px-3.5 py-3 text-xs min-w-[220px] space-y-2">
      <div className="border-b border-slate-100 dark:border-white/[0.08] pb-1.5">
        <div className="font-semibold text-slate-900 dark:text-white capitalize">
          {row.fullDate}
        </div>
        <div className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
          {row.washCount} lavage{row.washCount > 1 ? 's' : ''} · Panier moy.{' '}
          {formatFCFA(row.avgTicketFCFA)}
        </div>
      </div>

      <div className="space-y-1 font-mono tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400 font-sans">CA généré</span>
          <span className="font-bold text-cyan-600 dark:text-cyan-400">
            {formatFCFA(row.grossRevenueFCFA)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400 font-sans">Encaissé espèces</span>
          <span className="font-semibold text-slate-900 dark:text-white">
            {formatFCFA(row.cashInFCFA)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span className="text-slate-500 dark:text-slate-400 font-sans">Dépenses / Remb.</span>
          <span className="text-rose-500">-{formatFCFA(outflows)}</span>
        </div>
        <div className="flex items-center justify-between gap-4 pt-1 border-t border-slate-100 dark:border-white/[0.08]">
          <span className="text-slate-700 dark:text-slate-200 font-sans font-medium">
            Résultat net
          </span>
          <span
            className={`font-bold ${
              row.netRevenueFCFA >= 0 ? 'text-emerald-500' : 'text-rose-500'
            }`}
          >
            {formatFCFA(row.netRevenueFCFA)}
          </span>
        </div>
      </div>
    </div>
  );
};

export const DailyRevenueChart: React.FC<DailyRevenueChartProps> = ({
  analytics,
  period,
  scope,
}) => {
  const [mode, setMode] = useState<ChartViewMode>('revenue');

  const data = useMemo(
    () =>
      (analytics.dailyRevenueSeries ?? []).map((item) => ({
        ...item,
        outflowsFCFA: item.expensesFCFA + item.refundsFCFA,
      })),
    [analytics.dailyRevenueSeries]
  );

  const summary = useMemo(() => {
    const totalGross = data.reduce((s, d) => s + d.grossRevenueFCFA, 0);
    const totalWashes = data.reduce((s, d) => s + d.washCount, 0);
    const activeDays = Math.max(1, data.length);
    const avgDaily = Math.round(totalGross / activeDays);
    const peak = data.reduce(
      (best, cur) => (cur.grossRevenueFCFA > best.grossRevenueFCFA ? cur : best),
      data[0] ?? {
        label: '—',
        grossRevenueFCFA: 0,
      }
    );
    return { totalGross, totalWashes, avgDaily, peak };
  }, [data]);

  const formatYAxisFCFA = (value: number) => {
    if (value === 0) return '0';
    if (Math.abs(value) >= 1000000) return `${(value / 1000000).toFixed(1)}M`;
    if (Math.abs(value) >= 1000) return `${Math.round(value / 1000)}k`;
    return String(value);
  };

  return (
    <motion.section
      whileHover={{ y: -2, transition: { duration: 0.18 } }}
      className="xl:col-span-8 rounded-2xl bg-white dark:bg-[#131A26] erp-surface erp-surface-interactive p-5 sm:p-6 flex flex-col justify-between"
    >
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 mb-4">
        <div>
          <div className="flex items-center gap-2">
            <CalendarDays className="w-4 h-4 text-cyan-500 shrink-0" />
            <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
              Évolution journalière du chiffre d’affaires (FCFA)
            </h2>
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 font-mono tabular-nums">
            {period === '30d' ? '30 derniers jours' : '7 derniers jours'} ·{' '}
            {scope === 'ALL' ? 'Consolidé réseau' : 'Station active'} · Recalculé depuis les
            tickets encaissés et le grand livre
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F17] erp-surface-sub self-start shrink-0">
          {(
            [
              { id: 'revenue', label: 'CA & Net' },
              { id: 'cashflow', label: 'Flux & Charges' },
              { id: 'volume', label: 'Lavages' },
            ] as const
          ).map((tab) => {
            const active = mode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`relative min-h-[34px] px-2.5 py-1 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'text-cyan-700 dark:text-cyan-300'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {active && (
                  <motion.span
                    layoutId="daily-chart-mode-pill"
                    transition={SPRING_SNAPPY}
                    className="absolute inset-0 rounded-lg bg-white dark:bg-[#182234] border border-cyan-500/35 shadow-[0_4px_12px_-4px_rgba(6,182,212,0.45)]"
                  />
                )}
                <span className="relative z-10">{tab.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline quantitative summary strip */}
      <div className="grid grid-cols-3 gap-3 pb-4 mb-4 border-b border-slate-100 dark:border-white/[0.06]">
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Cumul période</div>
          <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-slate-900 dark:text-white mt-0.5">
            {formatFCFA(summary.totalGross)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">Moyenne / jour</div>
          <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-cyan-600 dark:text-cyan-400 mt-0.5">
            {formatFCFA(summary.avgDaily)}
          </div>
        </div>
        <div>
          <div className="text-[11px] text-slate-500 dark:text-slate-400">
            Pic ({summary.peak?.label ?? '—'})
          </div>
          <div className="text-sm sm:text-base font-bold font-mono tabular-nums text-emerald-500 mt-0.5">
            {formatFCFA(summary.peak?.grossRevenueFCFA ?? 0)}
          </div>
        </div>
      </div>

      {/* Recharts Detailed Daily Chart */}
      <div className="w-full h-[250px] sm:h-[275px] min-w-0">
        {data.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-slate-500 dark:text-slate-400">
            Aucune écriture journalière disponible sur cette période.
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={data}
              margin={{ top: 10, right: 10, left: -12, bottom: 2 }}
            >
              <defs>
                <linearGradient id="dailyCaAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#06B6D4" stopOpacity={0.36} />
                  <stop offset="95%" stopColor="#06B6D4" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="dailyBarCyanGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#06B6D4" stopOpacity={0.9} />
                  <stop offset="100%" stopColor="#0891B2" stopOpacity={0.55} />
                </linearGradient>
              </defs>

              <CartesianGrid
                strokeDasharray="3 4"
                vertical={false}
                stroke="rgba(148, 163, 184, 0.16)"
              />

              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                interval={period === '30d' ? 3 : 0}
                dy={6}
              />

              <YAxis
                axisLine={false}
                tickLine={false}
                tickFormatter={mode === 'volume' ? (v) => String(v) : formatYAxisFCFA}
                tick={{ fill: '#94A3B8', fontSize: 11, fontFamily: 'JetBrains Mono, monospace' }}
                width={52}
              />

              <Tooltip
                content={<DailyTooltip />}
                cursor={{ stroke: 'rgba(6, 182, 212, 0.35)', strokeWidth: 1.5 }}
              />

              {mode === 'revenue' && (
                <>
                  <Area
                    type="monotone"
                    dataKey="grossRevenueFCFA"
                    name="CA généré"
                    stroke="#06B6D4"
                    strokeWidth={2.5}
                    fill="url(#dailyCaAreaGrad)"
                    activeDot={{ r: 6, fill: '#22D3EE', stroke: '#0B0F17', strokeWidth: 2 }}
                  />
                  <Line
                    type="monotone"
                    dataKey="netRevenueFCFA"
                    name="Résultat net"
                    stroke="#10B981"
                    strokeWidth={2.2}
                    dot={{ r: 3, fill: '#10B981', strokeWidth: 0 }}
                    activeDot={{ r: 5.5, fill: '#34D399', stroke: '#0B0F17', strokeWidth: 2 }}
                  />
                </>
              )}

              {mode === 'cashflow' && (
                <>
                  <Bar
                    dataKey="cashInFCFA"
                    name="Encaissements"
                    fill="url(#dailyBarCyanGrad)"
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                  />
                  <Bar
                    dataKey="outflowsFCFA"
                    name="Dépenses & Remb."
                    fill="#F43F5E"
                    fillOpacity={0.78}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={28}
                  />
                  <Line
                    type="monotone"
                    dataKey="netRevenueFCFA"
                    name="Net caisse"
                    stroke="#10B981"
                    strokeWidth={2.2}
                    dot={{ r: 3, fill: '#10B981', strokeWidth: 0 }}
                  />
                </>
              )}

              {mode === 'volume' && (
                <>
                  <Bar
                    dataKey="washCount"
                    name="Lavages validés"
                    fill="#06B6D4"
                    fillOpacity={0.85}
                    radius={[6, 6, 0, 0]}
                    maxBarSize={32}
                  />
                </>
              )}
            </ComposedChart>
          </ResponsiveContainer>
        )}
      </div>

      {/* Legend footer */}
      <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.06] flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 dark:text-slate-400">
        <div className="flex flex-wrap items-center gap-4">
          {mode === 'revenue' && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500" />
                <span>Chiffre d’affaires brut (FCFA)</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                <span>Résultat net caisse (FCFA)</span>
              </span>
            </>
          )}
          {mode === 'cashflow' && (
            <>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500" />
                <span>Entrées espèces</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-rose-500" />
                <span>Sorties & Remboursements</span>
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-sm bg-emerald-500" />
                <span>Solde net journalier</span>
              </span>
            </>
          )}
          {mode === 'volume' && (
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm bg-cyan-500" />
              <span>Véhicules encaissés par jour ({summary.totalWashes} au total)</span>
            </span>
          )}
        </div>
        <span className="font-mono tabular-nums">Unité : XOF (FCFA)</span>
      </div>
    </motion.section>
  );
};
