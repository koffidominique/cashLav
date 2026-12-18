import React from 'react';
import { motion } from 'framer-motion';
import { ArrowUpRight, Building2 } from 'lucide-react';
import { EASE_OUT_EXPO } from '../../../lib/motion.ts';
import { formatFCFA, type AnalyticsOverview } from '../../../types/erp.ts';

interface StationComparisonCardProps {
  stations: AnalyticsOverview['stationComparison'];
  activeStationId: string;
  onSelectStation: (stationId: string) => void;
  compact?: boolean;
}

export const StationComparisonCard: React.FC<StationComparisonCardProps> = ({
  stations,
  activeStationId,
  onSelectStation,
  compact = false,
}) => {
  if (stations.length <= 1) return null;

  const sorted = [...stations].sort((a, b) => b.cashInFCFA - a.cashInFCFA);
  const maxCash = Math.max(1000, ...sorted.map((s) => s.cashInFCFA));

  return (
    <motion.section
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0, transition: { duration: 0.25, ease: EASE_OUT_EXPO } }}
      className={`rounded-2xl bg-white dark:bg-[#131A26] erp-surface ${
        compact ? 'p-4 mx-4' : 'p-5 sm:p-6'
      } space-y-3.5`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Building2 className="w-4 h-4 text-cyan-500 shrink-0" />
          <div>
            <h3 className={`${compact ? 'text-xs' : 'text-base'} font-semibold text-slate-900 dark:text-white`}>
              Comparateur multi-stations ({sorted.length} sites)
            </h3>
            {!compact && (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Classement par encaissements espèces · cliquez une station pour basculer
              </p>
            )}
          </div>
        </div>
        <span className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
          Total {formatFCFA(sorted.reduce((sum, s) => sum + s.cashInFCFA, 0))}
        </span>
      </div>

      <div className={`grid grid-cols-1 ${compact ? '' : 'md:grid-cols-2 xl:grid-cols-3'} gap-3`}>
        {sorted.map((st, idx) => {
          const isActive = st.stationId === activeStationId;
          const pct = Math.max(6, Math.round((st.cashInFCFA / maxCash) * 100));
          return (
            <button
              key={st.stationId}
              type="button"
              onClick={() => onSelectStation(st.stationId)}
              className={`text-left rounded-xl p-3.5 border transition-colors cursor-pointer ${
                isActive
                  ? 'bg-cyan-500/10 border-cyan-500/45'
                  : 'bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub hover:border-cyan-500/35'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate flex items-center gap-1.5">
                    <span className="font-mono text-cyan-600 dark:text-cyan-400">0{idx + 1}.</span>
                    <span className="truncate">{st.stationName}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {st.commune} · {st.activeBays}/{st.totalBays} baies occ. ·{' '}
                    <span className={st.cashSessionOpen ? 'text-emerald-500' : 'text-slate-400'}>
                      {st.cashSessionOpen ? 'Caisse ouverte' : 'Fermée'}
                    </span>
                  </div>
                </div>
                <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              </div>

              <div className="mt-2.5 h-1.5 w-full rounded-full bg-slate-200/70 dark:bg-white/[0.06] overflow-hidden">
                <div
                  className={`h-full rounded-full ${isActive ? 'bg-cyan-500' : 'bg-emerald-500'}`}
                  style={{ width: `${pct}%` }}
                />
              </div>

              <div className="mt-2.5 flex items-center justify-between text-[11px] font-mono tabular-nums">
                <span className="text-slate-900 dark:text-white font-semibold">
                  {formatFCFA(st.cashInFCFA)}
                </span>
                <span className="text-slate-500 dark:text-slate-400">
                  {st.washCount} lav. · Net {formatFCFA(st.netCashFCFA)}
                </span>
              </div>
            </button>
          );
        })}
      </div>
    </motion.section>
  );
};
