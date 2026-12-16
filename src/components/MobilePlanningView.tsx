import React from 'react';
import { motion } from 'framer-motion';
import { CalendarDays, Clock, User, CheckCircle, AlertTriangle } from 'lucide-react';
import { formatFCFA, type Washer, type WorkspaceSnapshot } from '../types/erp.ts';

interface MobilePlanningViewProps {
  workspace: WorkspaceSnapshot;
  actorRole: string;
}

const DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

const STATUS_COLOR: Record<string, string> = {
  DISPONIBLE: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border-emerald-500/40',
  EN_POSTE: 'text-amber-600 dark:text-amber-400 bg-amber-500/15 border-amber-500/40',
  REPOS: 'text-slate-500 dark:text-slate-400 bg-slate-500/15 border-slate-500/40',
};

export function MobilePlanningView({ workspace, actorRole }: MobilePlanningViewProps) {
  const washers = workspace.washers;
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const today = new Date();
  const todayIndex = today.getDay() === 0 ? 6 : today.getDay() - 1;

  const availableCount = washers.filter((w) => w.status === 'DISPONIBLE').length;
  const onPosteCount = washers.filter((w) => w.status === 'EN_POSTE').length;
  const reposCount = washers.filter((w) => w.status === 'REPOS').length;

  return (
    <div className="space-y-3 pt-2 pb-24">
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="px-4 space-y-2"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-900 dark:text-white truncate">
            Planning laveurs · {activeStation?.name}
          </h2>
          <span className="text-[10px] font-medium text-cyan-600 dark:text-cyan-400">
            {DAYS[todayIndex]}
          </span>
        </div>
        <p className="text-[10px] text-slate-500 dark:text-slate-400">
          Organisation des équipes et affectation des missions.
        </p>
      </motion.div>

      {/* Team status strip */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="px-4 grid grid-cols-3 gap-2"
      >
        <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-2.5 text-center">
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">Disponibles</div>
          <div className="text-sm font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
            {availableCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-2.5 text-center">
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">En poste</div>
          <div className="text-sm font-bold font-mono tabular-nums text-amber-600 dark:text-amber-400">
            {onPosteCount}
          </div>
        </div>
        <div className="rounded-xl border border-slate-200/60 dark:border-white/[0.06] bg-white dark:bg-[#131A26] p-2.5 text-center">
          <div className="text-[10px] text-slate-500 dark:text-slate-400 mb-0.5">Repos</div>
          <div className="text-sm font-bold font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {reposCount}
          </div>
        </div>
      </motion.div>

      {/* Washer list */}
      <motion.div
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        className="px-4 space-y-2"
      >
        <div className="flex items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-white/[0.06]">
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Équipe
          </span>
          <span className="text-[10px] text-slate-500 dark:text-slate-400">
            {washers.length} laveur{washers.length > 1 ? 's' : ''}
          </span>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
          {washers.length === 0 ? (
            <div className="px-3 py-6 text-center text-[11px] text-slate-500 dark:text-slate-400">
              Aucun laveur affecté à cette station.
            </div>
          ) : (
            washers.map((washer) => {
              const statusColor = STATUS_COLOR[washer.status] || STATUS_COLOR.REPOS;
              return (
                <motion.div
                  key={washer.id}
                  initial={{ opacity: 0, x: -8 }}
                  animate={{ opacity: 1, x: 0 }}
                  className="px-3 py-3 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs">
                      <span className="font-medium text-slate-900 dark:text-white truncate">
                        {washer.fullName}
                      </span>
                      <span
                        className={`text-[9px] px-2 py-0.5 rounded border ${statusColor}`}
                      >
                        {washer.status === 'DISPONIBLE' ? 'Disponible' : washer.status === 'EN_POSTE' ? 'En poste' : 'Repos'}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 flex items-center gap-1">
                      <User className="w-3 h-3 shrink-0" />
                      <span>{washer.specialty}</span>
                      {washer.phone && <span>· {washer.phone}</span>}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                      {washer.teamRole === 'CHEF_EQUIPE' ? 'Chef' : 'Laveur'}
                    </div>
                  </div>
                </motion.div>
              );
            })
          )}
        </div>
      </motion.div>

      {/* Empty state / daily missions placeholder */}
      <div className="px-4 rounded-xl border border-dashed border-slate-200/50 dark:border-white/[0.05] bg-slate-50/50 dark:bg-white/[0.02] p-4">
        <div className="flex items-center gap-2 text-xs mb-2">
          <AlertTriangle className="w-4 h-4 text-slate-400 shrink-0" />
          <span className="text-slate-500 dark:text-slate-400">Aucune mission planifiée aujourd’hui</span>
        </div>
        <p className="text-[10px] text-slate-500 dark:text-slate-400">
          Les missions apparaissent ici lorsqu’un véhicule est affecté à un laveur depuis l’accueil.
        </p>
      </div>
    </div>
  );
}
