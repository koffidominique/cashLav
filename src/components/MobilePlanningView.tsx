import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { CarFront, Clock, User, AlertTriangle } from 'lucide-react';
import { formatFCFA, type WashTicket, type WeeklyShiftAssignment, type WorkspaceSnapshot } from '../types/erp.ts';

interface MobilePlanningViewProps {
  workspace: WorkspaceSnapshot;
  actorRole: string;
}

const ATTENDANCE_LABELS: Record<string, string> = {
  PLANIFIE: 'Planifié',
  PRESENT: 'Pointé',
  EN_RETARD: 'En retard',
  ABSENT: 'Absent',
  CONGE: 'Congé',
};

const MISSION_STATUS: Record<string, { label: string; cls: string }> = {
  EN_ATTENTE: { label: 'En attente', cls: 'text-slate-600 dark:text-slate-300 bg-slate-500/15 border-slate-500/40' },
  EN_LAVAGE: { label: 'En lavage', cls: 'text-amber-600 dark:text-amber-400 bg-amber-500/15 border-amber-500/40' },
  FINITION: { label: 'Finition', cls: 'text-indigo-600 dark:text-indigo-400 bg-indigo-500/15 border-indigo-500/40' },
  PRET_A_ENCAISSER: { label: 'Prêt à encaisser', cls: 'text-cyan-600 dark:text-cyan-400 bg-cyan-500/15 border-cyan-500/40' },
  PAYE_ESPECES: { label: 'Payé', cls: 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/15 border-emerald-500/40' },
};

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

  // Missions du jour : tickets actifs assignés à un laveur de la station,
  // plus le pointage réel (weeklyShifts) du jour.
  const todayISO = today.toISOString().slice(0, 10);
  const activeStatuses = ['EN_ATTENTE', 'EN_LAVAGE', 'FINITION', 'PRET_A_ENCAISSER'];
  const missions = useMemo(
    () =>
      workspace.tickets.filter(
        (t) => t.washerId && activeStatuses.includes(t.status)
      ),
    [workspace.tickets]
  );
  const todayShifts = useMemo(
    () => workspace.weeklyShifts.filter((s) => s.stationId === workspace.activeStationId && s.dateISO === todayISO),
    [workspace.weeklyShifts, workspace.activeStationId, todayISO]
  );
  const shiftFor = (washerId: string): WeeklyShiftAssignment | undefined =>
    todayShifts.find((s) => s.washerId === washerId);
  const missionsOf = (washerId: string): WashTicket[] =>
    missions.filter((m) => m.washerId === washerId);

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
                    {(() => {
                      const shift = shiftFor(washer.id);
                      const count = missionsOf(washer.id).length;
                      if (!shift && count === 0) return null;
                      return (
                        <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[9px]">
                          {shift && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-100 dark:bg-white/[0.05] text-slate-600 dark:text-slate-300">
                              <Clock className="w-2.5 h-2.5" />
                              {shift.startTime}–{shift.endTime}
                              {shift.attendance !== 'PLANIFIE' && ` · ${ATTENDANCE_LABELS[shift.attendance] ?? shift.attendance}`}
                            </span>
                          )}
                          {count > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-600 dark:text-cyan-300 font-semibold">
                              {count} mission{count > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>
                      );
                    })()}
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

      {/* Missions du jour (tickets réels affectés aux laveurs) */}
      <div className="px-4 space-y-2">
        <div className="flex items-center justify-between px-1">
          <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">
            Missions du jour
          </span>
          <span className="text-[10px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
            {missions.length}
          </span>
        </div>
        {missions.length === 0 ? (
          <div className="rounded-xl border border-dashed border-slate-200/50 dark:border-white/[0.05] bg-slate-50/50 dark:bg-white/[0.02] p-4">
            <div className="flex items-center gap-2 text-xs mb-1">
              <AlertTriangle className="w-4 h-4 text-slate-400 shrink-0" />
              <span className="text-slate-500 dark:text-slate-400">Aucune mission active aujourd’hui</span>
            </div>
            <p className="text-[10px] text-slate-500 dark:text-slate-400">
              Les missions apparaissent dès qu’un lavage est affecté à un laveur (nouvelle commande ou baie).
            </p>
          </div>
        ) : (
          missions.map((t) => {
            const st = MISSION_STATUS[t.status] ?? MISSION_STATUS.EN_ATTENTE;
            const washer = washers.find((w) => w.id === t.washerId);
            return (
              <motion.div
                key={t.id}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-xs">
                    <CarFront className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                    <span className="font-mono font-semibold text-slate-900 dark:text-white">{t.licensePlate}</span>
                    <span className={`text-[9px] px-1.5 py-0.5 rounded border ${st.cls}`}>{st.label}</span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {washer?.fullName ?? 'Laveur'} · {t.packageName}
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <div className="text-xs font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {formatFCFA(t.totalFCFA)}
                  </div>
                  {t.bayId && <div className="text-[9px] text-slate-400">Baie</div>}
                </div>
              </motion.div>
            );
          })
        )}
      </div>
    </div>
  );
}
