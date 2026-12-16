import React, { useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarCheck2,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileSpreadsheet,
  Plus,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus.ts';
import {
  BUTTON_HOVER,
  BUTTON_TAP,
  CARD_HOVER_LIFT,
  EASE_OUT_EXPO,
  STAGGER_CONTAINER,
  STAGGER_ITEM,
} from '../lib/motion.ts';
import {
  ATTENDANCE_STATE_LABELS,
  LEAVE_TYPE_LABELS,
  SHIFT_TYPE_LABELS,
  type AttendanceState,
  type LeaveType,
  type ShiftType,
  type UserRole,
  type Washer,
  type WasherRotationGroup,
  type WasherTeamRole,
  type WeeklyShiftAssignment,
  type WorkspaceSnapshot,
} from '../types/erp.ts';

interface PlanningViewProps {
  workspace: WorkspaceSnapshot;
  actorRole: UserRole;
  onUpsertShift: (payload: {
    washerId: string;
    dateISO: string;
    shiftType: ShiftType;
    attendance?: AttendanceState;
    checkInTime?: string;
    note?: string;
  }) => Promise<void>;
  onGenerateRotation: (payload: {
    weekStartISO: string;
    mode: 'MATIN_SOIR_ALTERNE' | 'EQUIPE_CONTINU';
  }) => Promise<void>;
  onCreateLeave: (payload: {
    washerId: string;
    leaveType: LeaveType;
    startDateISO: string;
    endDateISO: string;
    reason: string;
  }) => Promise<void>;
  onReviewLeave: (leaveId: string, status: 'APPROUVE' | 'REFUSE') => Promise<void>;
  onUpdateWasherRole: (
    washerId: string,
    payload: { teamRole?: WasherTeamRole; rotationGroup?: WasherRotationGroup }
  ) => Promise<void>;
}

function getMondayClientISO(dateInput: Date | string = new Date()): string {
  const d =
    typeof dateInput === 'string'
      ? new Date(`${dateInput.slice(0, 10)}T12:00:00.000Z`)
      : new Date(dateInput);
  const day = d.getUTCDay();
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return d.toISOString().slice(0, 10);
}

function addDaysClientISO(baseISO: string, days: number): string {
  const d = new Date(`${baseISO.slice(0, 10)}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const SHORT_DAYS = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];

function shiftShortLabel(shiftType: ShiftType): string {
  switch (shiftType) {
    case 'MATIN':
      return 'Matin';
    case 'APRES_MIDI':
      return 'Soir';
    case 'JOURNEE':
      return 'Journée';
    case 'REPOS_HEBDO':
      return 'Repos';
    case 'CONGE_ANNUEL':
      return 'Congé';
    case 'ABSENCE_JUSTIFIEE':
      return 'Perm.';
    case 'ABSENCE_INJUSTIFIEE':
      return 'Absent';
  }
}

function computeHoursForShift(shift?: WeeklyShiftAssignment): number {
  if (!shift) return 0;
  if (
    shift.shiftType === 'REPOS_HEBDO' ||
    shift.shiftType === 'CONGE_ANNUEL' ||
    shift.shiftType === 'ABSENCE_JUSTIFIEE' ||
    shift.shiftType === 'ABSENCE_INJUSTIFIEE'
  ) {
    return 0;
  }
  if (shift.shiftType === 'JOURNEE') return 10;
  return 7.5;
}

export function buildPlanningCSVContent(
  stationName: string,
  weekStartISO: string,
  washers: Washer[],
  shifts: WeeklyShiftAssignment[]
): string {
  const days = SHORT_DAYS.map((name, i) => ({
    label: `${name} ${addDaysClientISO(weekStartISO, i)}`,
    dateISO: addDaysClientISO(weekStartISO, i),
  }));
  const headers = ['Employé', 'Rôle', 'Équipe Rotation', ...days.map((d) => d.label), 'Heures prévues'];
  const esc = (v: string | number) => `"${String(v).replace(/"/g, '""')}"`;

  const rows = washers.map((w) => {
    let totalHours = 0;
    const cells = days.map((d) => {
      const sh = shifts.find((s) => s.washerId === w.id && s.dateISO === d.dateISO);
      if (!sh) return 'Non planifié';
      totalHours += computeHoursForShift(sh);
      return `${shiftShortLabel(sh.shiftType)} (${ATTENDANCE_STATE_LABELS[sh.attendance]})`;
    });
    return [
      w.fullName,
      w.teamRole === 'CHEF_EQUIPE' ? 'Chef d’équipe' : 'Laveur',
      w.rotationGroup ?? 'EQUIPE_A',
      ...cells,
      `${totalHours}h`,
    ]
      .map(esc)
      .join(';');
  });

  return `\uFEFF${[
    [`Station: ${stationName}`, `Semaine du ${weekStartISO}`].map(esc).join(';'),
    headers.map(esc).join(';'),
    ...rows,
  ].join('\n')}`;
}

export const PlanningView: React.FC<PlanningViewProps> = ({
  workspace,
  actorRole,
  onUpsertShift,
  onGenerateRotation,
  onCreateLeave,
  onReviewLeave,
  onUpdateWasherRole,
}) => {
  const isOnline = useOnlineStatus();
  const canManagePlanning = actorRole !== 'CASHIER';
  const activeStation = workspace.stations.find((s) => s.id === workspace.activeStationId);
  const todayISO = new Date().toISOString().slice(0, 10);

  const [weekStartISO, setWeekStartISO] = useState<string>(() => getMondayClientISO(new Date()));
  const [rotationMode, setRotationMode] = useState<'MATIN_SOIR_ALTERNE' | 'EQUIPE_CONTINU'>(
    'MATIN_SOIR_ALTERNE'
  );
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'CHEF_EQUIPE' | 'LAVEUR'>('ALL');

  const [selectedCell, setSelectedCell] = useState<{
    washer: Washer;
    dateISO: string;
    dayLabel: string;
  } | null>(null);
  const [editShiftType, setEditShiftType] = useState<ShiftType>('MATIN');
  const [editAttendance, setEditAttendance] = useState<AttendanceState>('PLANIFIE');
  const [editCheckIn, setEditCheckIn] = useState<string>('');
  const [editNote, setEditNote] = useState<string>('');

  // Leave request form state
  const [leaveWasherId, setLeaveWasherId] = useState<string>(workspace.washers[0]?.id ?? '');
  const [leaveType, setLeaveType] = useState<LeaveType>('CONGE_ANNUEL');
  const [leaveStart, setLeaveStart] = useState<string>(() => addDaysClientISO(getMondayClientISO(), 7));
  const [leaveEnd, setLeaveEnd] = useState<string>(() => addDaysClientISO(getMondayClientISO(), 8));
  const [leaveReason, setLeaveReason] = useState<string>('');

  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const weekDays = useMemo(() => {
    return SHORT_DAYS.map((shortDay, index) => {
      const dateISO = addDaysClientISO(weekStartISO, index);
      return {
        index,
        shortDay,
        dateISO,
        label: `${shortDay} ${dateISO.slice(8, 10)}/${dateISO.slice(5, 7)}`,
        isToday: dateISO === todayISO,
      };
    });
  }, [weekStartISO, todayISO]);

  const sortedWashers = useMemo(() => {
    return [...workspace.washers]
      .filter((w) => roleFilter === 'ALL' || (w.teamRole ?? 'LAVEUR') === roleFilter)
      .sort((a, b) => {
        const ra = a.teamRole === 'CHEF_EQUIPE' ? 0 : 1;
        const rb = b.teamRole === 'CHEF_EQUIPE' ? 0 : 1;
        if (ra !== rb) return ra - rb;
        return a.fullName.localeCompare(b.fullName, 'fr');
      });
  }, [workspace.washers, roleFilter]);

  const shiftsByKey = useMemo(() => {
    const map = new Map<string, WeeklyShiftAssignment>();
    for (const s of workspace.weeklyShifts) {
      map.set(`${s.washerId}_${s.dateISO}`, s);
    }
    return map;
  }, [workspace.weeklyShifts]);

  const weekShifts = useMemo(() => {
    const dateSet = new Set(weekDays.map((d) => d.dateISO));
    return workspace.weeklyShifts.filter((s) => dateSet.has(s.dateISO));
  }, [workspace.weeklyShifts, weekDays]);

  const kpis = useMemo(() => {
    const teamLeads = workspace.washers.filter((w) => w.teamRole === 'CHEF_EQUIPE').length;
    const activeShifts = weekShifts.filter(
      (s) =>
        s.shiftType === 'MATIN' ||
        s.shiftType === 'APRES_MIDI' ||
        s.shiftType === 'JOURNEE'
    );
    const presentCount = activeShifts.filter((s) => s.attendance === 'PRESENT').length;
    const lateCount = activeShifts.filter((s) => s.attendance === 'EN_RETARD').length;
    const absentCount = activeShifts.filter((s) => s.attendance === 'ABSENT').length;
    const totalHours = weekShifts.reduce((sum, s) => sum + computeHoursForShift(s), 0);
    const pendingLeaves = workspace.leaveRequests.filter((l) => l.status === 'EN_ATTENTE').length;
    const approvedLeaves = workspace.leaveRequests.filter((l) => l.status === 'APPROUVE').length;

    return {
      totalStaff: workspace.washers.length,
      teamLeads,
      activeShiftsCount: activeShifts.length,
      presentCount,
      lateCount,
      absentCount,
      totalHours,
      pendingLeaves,
      approvedLeaves,
    };
  }, [workspace.washers, weekShifts, workspace.leaveRequests]);

  const openCellEditor = (washer: Washer, dateISO: string, dayLabel: string) => {
    const existing = shiftsByKey.get(`${washer.id}_${dateISO}`);
    setSelectedCell({ washer, dateISO, dayLabel });
    setEditShiftType(existing?.shiftType ?? 'MATIN');
    setEditAttendance(existing?.attendance ?? 'PLANIFIE');
    setEditCheckIn(existing?.checkInTime ?? '');
    setEditNote(existing?.note ?? '');
    setFeedback('');
    setErrorMsg('');
  };

  const handleSaveCell = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedCell || !isOnline) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onUpsertShift({
        washerId: selectedCell.washer.id,
        dateISO: selectedCell.dateISO,
        shiftType: editShiftType,
        attendance: editAttendance,
        checkInTime: editCheckIn.trim() || undefined,
        note: editNote.trim() || undefined,
      });
      setFeedback(`Créneau mis à jour pour ${selectedCell.washer.fullName} (${selectedCell.dayLabel}).`);
      setSelectedCell(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour planning');
    } finally {
      setBusy(false);
    }
  };

  const handleQuickAttendance = async (
    washer: Washer,
    dateISO: string,
    attendance: AttendanceState,
    shiftType: ShiftType
  ) => {
    if (!isOnline) return;
    setBusy(true);
    setErrorMsg('');
    try {
      const nowHM = new Date().toTimeString().slice(0, 5);
      await onUpsertShift({
        washerId: washer.id,
        dateISO,
        shiftType,
        attendance,
        checkInTime: attendance === 'PRESENT' || attendance === 'EN_RETARD' ? nowHM : undefined,
      });
      setFeedback(`Pointage "${ATTENDANCE_STATE_LABELS[attendance]}" enregistré pour ${washer.fullName}.`);
      setSelectedCell(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur pointage');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateWeek = async () => {
    if (!isOnline || !canManagePlanning) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onGenerateRotation({ weekStartISO, mode: rotationMode });
      setFeedback(
        `Rotation hebdomadaire générée pour la semaine du ${weekStartISO} (congés et pointages existants conservés).`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur génération rotation');
    } finally {
      setBusy(false);
    }
  };

  const handleExportCSV = () => {
    const csv = buildPlanningCSVContent(
      activeStation?.name ?? 'Station',
      weekStartISO,
      sortedWashers,
      weekShifts
    );
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `Planning-${activeStation?.code ?? 'ST'}-${weekStartISO}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleLeaveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isOnline || !leaveWasherId || !leaveReason.trim()) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onCreateLeave({
        washerId: leaveWasherId,
        leaveType,
        startDateISO: leaveStart,
        endDateISO: leaveEnd,
        reason: leaveReason.trim(),
      });
      setLeaveReason('');
      setFeedback('Demande de congé / permission enregistrée.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur demande congé');
    } finally {
      setBusy(false);
    }
  };

  const handleRoleChange = async (washerId: string, payload: { teamRole?: WasherTeamRole; rotationGroup?: WasherRotationGroup }) => {
    setErrorMsg('');
    try { await onUpdateWasherRole(washerId, payload); }
    catch (err) { setErrorMsg(err instanceof Error ? err.message : 'Erreur mise à jour rôle'); }
  };

  const handleReviewLeave = async (leaveId: string, status: 'APPROUVE' | 'REFUSE') => {
    if (!isOnline || !canManagePlanning) return;
    setBusy(true);
    setFeedback('');
    setErrorMsg('');
    try {
      await onReviewLeave(leaveId, status);
      setFeedback(
        status === 'APPROUVE'
          ? 'Congé approuvé et reporté automatiquement dans le planning hebdomadaire.'
          : 'Demande de congé refusée.'
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Erreur validation congé');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Week Controls */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div>
          <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
            Plannings & Présences hebdomadaires · {activeStation?.name}
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Rotations Matin / Soir des laveurs et chefs d’équipe, pointage journalier et suivi des congés
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center rounded-xl bg-white dark:bg-[#131A26] erp-surface p-1 gap-1">
            <button
              type="button"
              onClick={() => setWeekStartISO(addDaysClientISO(weekStartISO, -7))}
              aria-label="Semaine précédente"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setWeekStartISO(getMondayClientISO(new Date()))}
              className="min-h-[36px] px-3 rounded-lg text-xs font-mono font-semibold text-slate-900 dark:text-white hover:bg-slate-100 dark:hover:bg-white/[0.06] cursor-pointer whitespace-nowrap"
            >
              Sem. {weekStartISO.slice(8, 10)}/{weekStartISO.slice(5, 7)} →{' '}
              {addDaysClientISO(weekStartISO, 6).slice(8, 10)}/
              {addDaysClientISO(weekStartISO, 6).slice(5, 7)}
            </button>
            <button
              type="button"
              onClick={() => setWeekStartISO(addDaysClientISO(weekStartISO, 7))}
              aria-label="Semaine suivante"
              className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-white/[0.06] text-slate-600 dark:text-slate-300 cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportCSV}
            className="min-h-[40px] px-3.5 rounded-xl bg-white dark:bg-[#131A26] erp-surface text-xs font-semibold text-slate-700 dark:text-slate-200 hover:text-cyan-500 inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <FileSpreadsheet className="w-4 h-4 text-emerald-500" />
            <span>Exporter CSV</span>
          </button>
        </div>
      </div>

      <AnimatePresence>
        {feedback && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-xl bg-emerald-500/10 border border-emerald-500/35 px-4 py-3 text-xs font-medium text-emerald-600 dark:text-emerald-400 flex items-center gap-2"
          >
            <Check className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {errorMsg && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="rounded-xl bg-rose-500/10 border border-rose-500/35 px-4 py-3 text-xs font-medium text-rose-500"
          >
            {errorMsg}
          </motion.div>
        )}
      </AnimatePresence>

      {/* 4 KPI Strip */}
      <motion.div
        variants={STAGGER_CONTAINER}
        initial="hidden"
        animate="visible"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4"
      >
        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4 sm:p-5"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Effectif station</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.totalStaff} membres
          </div>
          <div className="mt-1 text-[11px] text-cyan-600 dark:text-cyan-400">
            {kpis.teamLeads} chef{kpis.teamLeads > 1 ? 's' : ''} d’équipe ·{' '}
            {kpis.totalStaff - kpis.teamLeads} laveurs
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4 sm:p-5"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Présences pointées</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-emerald-500">
            {kpis.presentCount} / {kpis.activeShiftsCount}
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400 font-mono">
            {kpis.lateCount} retard(s) · {kpis.absentCount} absence(s)
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4 sm:p-5"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Charge horaire semaine</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
            {kpis.totalHours} h
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            Rotations Matin (07h) & Soir (13h30)
          </div>
        </motion.div>

        <motion.div
          variants={STAGGER_ITEM}
          whileHover={CARD_HOVER_LIFT}
          className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-4 sm:p-5"
        >
          <div className="text-xs text-slate-500 dark:text-slate-400">Congés & Permissions</div>
          <div className="mt-1.5 text-xl font-bold font-mono tabular-nums text-amber-500">
            {kpis.pendingLeaves} en attente
          </div>
          <div className="mt-1 text-[11px] text-slate-500 dark:text-slate-400">
            {kpis.approvedLeaves} demande(s) validée(s)
          </div>
        </motion.div>
      </motion.div>

      {/* Toolbar: Role Filter + Rotation Generator */}
      <section className="rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#0B0F17] erp-surface-sub">
              {(
                [
                  { id: 'ALL', label: 'Toute l’équipe' },
                  { id: 'CHEF_EQUIPE', label: 'Chefs d’équipe' },
                  { id: 'LAVEUR', label: 'Laveurs' },
                ] as const
              ).map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setRoleFilter(f.id)}
                  className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                    roleFilter === f.id
                      ? 'bg-white dark:bg-[#182234] text-cyan-600 dark:text-cyan-300 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Cliquez sur un créneau pour pointer une présence ou modifier la rotation
            </span>
          </div>

          {canManagePlanning && (
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={rotationMode}
                onChange={(e) =>
                  setRotationMode(e.target.value as 'MATIN_SOIR_ALTERNE' | 'EQUIPE_CONTINU')
                }
                className="min-h-[38px] rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
              >
                <option value="MATIN_SOIR_ALTERNE">Rotation alternée Matin / Soir</option>
                <option value="EQUIPE_CONTINU">Équipes fixes (Chef Journée)</option>
              </select>
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="button"
                disabled={busy || !isOnline || workspace.washers.length === 0}
                onClick={handleGenerateWeek}
                className="min-h-[38px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Générer la semaine</span>
              </motion.button>
            </div>
          )}
        </div>

        {/* Inline Shift & Attendance Drawer */}
        <AnimatePresence>
          {selectedCell && (
            <motion.form
              initial={{ opacity: 0, y: -10, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1, transition: { duration: 0.2, ease: EASE_OUT_EXPO } }}
              exit={{ opacity: 0, y: -8, scale: 0.99 }}
              onSubmit={handleSaveCell}
              className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] border border-cyan-500/35 p-4 space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-sm font-semibold text-slate-900 dark:text-white">
                    {selectedCell.washer.fullName} · {selectedCell.dayLabel} ({selectedCell.dateISO})
                  </div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {selectedCell.washer.teamRole === 'CHEF_EQUIPE' ? 'Chef d’équipe' : 'Laveur'} ·{' '}
                    {selectedCell.washer.rotationGroup ?? 'EQUIPE_A'}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    disabled={busy || !isOnline}
                    onClick={() =>
                      handleQuickAttendance(
                        selectedCell.washer,
                        selectedCell.dateISO,
                        'PRESENT',
                        editShiftType
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-emerald-500/15 border border-emerald-500/35 text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 cursor-pointer"
                  >
                    Pointer Présent
                  </button>
                  <button
                    type="button"
                    disabled={busy || !isOnline}
                    onClick={() =>
                      handleQuickAttendance(
                        selectedCell.washer,
                        selectedCell.dateISO,
                        'EN_RETARD',
                        editShiftType
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-amber-500/15 border border-amber-500/35 text-[11px] font-semibold text-amber-600 dark:text-amber-300 cursor-pointer"
                  >
                    Retard
                  </button>
                  <button
                    type="button"
                    disabled={busy || !isOnline}
                    onClick={() =>
                      handleQuickAttendance(
                        selectedCell.washer,
                        selectedCell.dateISO,
                        'ABSENT',
                        'ABSENCE_INJUSTIFIEE'
                      )
                    }
                    className="min-h-[32px] px-2.5 rounded-lg bg-rose-500/15 border border-rose-500/35 text-[11px] font-semibold text-rose-500 cursor-pointer"
                  >
                    Absent
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedCell(null)}
                    aria-label="Fermer l’éditeur"
                    className="min-h-[32px] min-w-[32px] flex items-center justify-center text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    Créneau / Rotation
                  </label>
                  <select
                    value={editShiftType}
                    onChange={(e) => setEditShiftType(e.target.value as ShiftType)}
                    className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                  >
                    {(Object.keys(SHIFT_TYPE_LABELS) as ShiftType[]).map((st) => (
                      <option key={st} value={st}>
                        {SHIFT_TYPE_LABELS[st]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    Statut présence
                  </label>
                  <select
                    value={editAttendance}
                    onChange={(e) => setEditAttendance(e.target.value as AttendanceState)}
                    className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                  >
                    {(Object.keys(ATTENDANCE_STATE_LABELS) as AttendanceState[]).map((att) => (
                      <option key={att} value={att}>
                        {ATTENDANCE_STATE_LABELS[att]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    Heure pointage réelle
                  </label>
                  <input
                    type="time"
                    value={editCheckIn}
                    onChange={(e) => setEditCheckIn(e.target.value)}
                    className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                    Observation (optionnel)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      placeholder="Ex: Remplacement Baie 2"
                      className="flex-1 min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                    />
                    <button
                      type="submit"
                      disabled={busy || !isOnline}
                      className="min-h-[38px] px-3.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap"
                    >
                      Valider
                    </button>
                  </div>
                </div>
              </div>
            </motion.form>
          )}
        </AnimatePresence>

        {/* Weekly Matrix Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead>
              <tr className="border-b border-slate-100 dark:border-white/[0.08] text-slate-500 dark:text-slate-400">
                <th className="py-3 pr-3 font-medium min-w-[175px]">Équipe station</th>
                {weekDays.map((day) => (
                  <th
                    key={day.dateISO}
                    className={`py-3 px-2 text-center font-medium min-w-[104px] whitespace-nowrap ${
                      day.isToday ? 'text-cyan-600 dark:text-cyan-400 font-semibold' : ''
                    }`}
                  >
                    <div>{day.label}</div>
                    {day.isToday && (
                      <div className="text-[10px] font-normal text-cyan-500">Aujourd’hui</div>
                    )}
                  </th>
                ))}
                <th className="py-3 pl-3 text-right font-medium whitespace-nowrap">Heures</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {sortedWashers.length === 0 ? (
                <tr>
                  <td colSpan={9} className="py-8 text-center text-xs text-slate-500">
                    Aucun membre d’équipe correspondant sur cette station.
                  </td>
                </tr>
              ) : (
                sortedWashers.map((w) => {
                  const totalHours = weekDays.reduce(
                    (sum, d) => sum + computeHoursForShift(shiftsByKey.get(`${w.id}_${d.dateISO}`)),
                    0
                  );
                  return (
                    <tr
                      key={w.id}
                      className="hover:bg-slate-50/70 dark:hover:bg-white/[0.02] transition-colors"
                    >
                      <td className="py-3 pr-3 align-middle">
                        <div className="font-semibold text-slate-900 dark:text-white flex items-center gap-1.5">
                          {w.teamRole === 'CHEF_EQUIPE' && (
                            <ShieldCheck className="w-3.5 h-3.5 text-cyan-500 shrink-0" />
                          )}
                          <span className="truncate">{w.fullName}</span>
                        </div>
                        <div className="text-[11px] text-slate-500 dark:text-slate-400">
                          {w.teamRole === 'CHEF_EQUIPE' ? 'Chef d’équipe' : 'Laveur'} ·{' '}
                          {w.rotationGroup === 'EQUIPE_B'
                            ? 'Éq. B'
                            : w.rotationGroup === 'POLYVALENT'
                              ? 'Polyvalent'
                              : 'Éq. A'}
                        </div>
                      </td>

                      {weekDays.map((day) => {
                        const sh = shiftsByKey.get(`${w.id}_${day.dateISO}`);
                        const isSelected =
                          selectedCell?.washer.id === w.id && selectedCell?.dateISO === day.dateISO;
                        const isRestOrLeave =
                          sh &&
                          (sh.shiftType === 'REPOS_HEBDO' ||
                            sh.shiftType === 'CONGE_ANNUEL' ||
                            sh.shiftType === 'ABSENCE_JUSTIFIEE' ||
                            sh.shiftType === 'ABSENCE_INJUSTIFIEE');

                        let cellClass =
                          'border-slate-200 dark:border-white/[0.08] bg-slate-50/60 dark:bg-[#0B0F17] text-slate-600 dark:text-slate-300';
                        if (sh?.shiftType === 'MATIN') {
                          cellClass =
                            'border-cyan-500/30 bg-cyan-500/10 text-cyan-700 dark:text-cyan-300';
                        } else if (sh?.shiftType === 'APRES_MIDI') {
                          cellClass =
                            'border-indigo-500/30 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300';
                        } else if (sh?.shiftType === 'JOURNEE') {
                          cellClass =
                            'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300';
                        } else if (
                          sh?.shiftType === 'CONGE_ANNUEL' ||
                          sh?.shiftType === 'ABSENCE_JUSTIFIEE'
                        ) {
                          cellClass =
                            'border-amber-500/35 bg-amber-500/10 text-amber-700 dark:text-amber-300';
                        } else if (sh?.shiftType === 'ABSENCE_INJUSTIFIEE') {
                          cellClass =
                            'border-rose-500/35 bg-rose-500/10 text-rose-600 dark:text-rose-400';
                        }

                        return (
                          <td key={day.dateISO} className="py-2 px-1.5 align-middle">
                            <button
                              type="button"
                              onClick={() => openCellEditor(w, day.dateISO, day.label)}
                              className={`w-full min-h-[54px] rounded-xl border px-2 py-1.5 text-left transition-all cursor-pointer ${cellClass} ${
                                isSelected ? 'ring-2 ring-cyan-500' : 'hover:brightness-105'
                              }`}
                            >
                              {!sh ? (
                                <span className="text-[11px] text-slate-400">+ Planifier</span>
                              ) : (
                                <>
                                  <div className="flex items-center justify-between gap-1">
                                    <span className="font-semibold text-[11px] truncate">
                                      {shiftShortLabel(sh.shiftType)}
                                    </span>
                                    {!isRestOrLeave && (
                                      <span className="font-mono text-[10px] opacity-80">
                                        {sh.startTime.slice(0, 2)}h
                                      </span>
                                    )}
                                  </div>
                                  <div
                                    className={`mt-0.5 text-[10px] font-mono truncate ${
                                      sh.attendance === 'PRESENT'
                                        ? 'text-emerald-600 dark:text-emerald-400'
                                        : sh.attendance === 'EN_RETARD'
                                          ? 'text-amber-600 dark:text-amber-300'
                                          : sh.attendance === 'ABSENT'
                                            ? 'text-rose-500'
                                            : 'opacity-75'
                                    }`}
                                  >
                                    {ATTENDANCE_STATE_LABELS[sh.attendance]}
                                    {sh.checkInTime ? ` · ${sh.checkInTime}` : ''}
                                  </div>
                                </>
                              )}
                            </button>
                          </td>
                        );
                      })}

                      <td className="py-3 pl-3 text-right font-mono tabular-nums font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                        {totalHours} h
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
            <tfoot>
              <tr className="border-t border-slate-200 dark:border-white/[0.10] text-[11px] text-slate-500 dark:text-slate-400">
                <td className="py-3 pr-3 font-medium">Couverture opérationnelle</td>
                {weekDays.map((day) => {
                  const dayShifts = weekShifts.filter((s) => s.dateISO === day.dateISO);
                  const morning = dayShifts.filter(
                    (s) => s.shiftType === 'MATIN' || s.shiftType === 'JOURNEE'
                  ).length;
                  const evening = dayShifts.filter(
                    (s) => s.shiftType === 'APRES_MIDI' || s.shiftType === 'JOURNEE'
                  ).length;
                  return (
                    <td key={day.dateISO} className="py-3 px-1.5 text-center font-mono tabular-nums">
                      <div>Matin: {morning}</div>
                      <div>Soir: {evening}</div>
                    </td>
                  );
                })}
                <td className="py-3 pl-3 text-right font-mono font-semibold text-cyan-600 dark:text-cyan-400">
                  {kpis.totalHours} h
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      {/* Bottom 2-column Split: Rotation Roles + Leave Requests */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Staff Roles & Rotation Groups */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-cyan-500" />
                <span>Chefs d’équipe & Groupes de rotation</span>
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Répartition Équipe A / Équipe B utilisée lors de la génération automatique
              </p>
            </div>
          </div>

          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
            {workspace.washers.map((w) => (
              <div key={w.id} className="py-3 flex flex-wrap items-center justify-between gap-2.5">
                <div className="min-w-0">
                  <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                    {w.fullName}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    {w.specialty}
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <select
                    disabled={!canManagePlanning || !isOnline || busy}
                    value={w.teamRole ?? 'LAVEUR'}
                    onChange={(e) =>
                      handleRoleChange(w.id, { teamRole: e.target.value as WasherTeamRole })
                    }
                    className="min-h-[34px] rounded-lg bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-[11px] font-medium text-slate-800 dark:text-slate-200 disabled:opacity-60"
                  >
                    <option value="LAVEUR">Laveur</option>
                    <option value="CHEF_EQUIPE">Chef d’équipe</option>
                  </select>
                  <select
                    disabled={!canManagePlanning || !isOnline || busy}
                    value={w.rotationGroup ?? 'EQUIPE_A'}
                    onChange={(e) =>
                      handleRoleChange(w.id, {
                        rotationGroup: e.target.value as WasherRotationGroup,
                      })
                    }
                    className="min-h-[34px] rounded-lg bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub px-2.5 text-[11px] font-medium text-slate-800 dark:text-slate-200 disabled:opacity-60"
                  >
                    <option value="EQUIPE_A">Équipe A</option>
                    <option value="EQUIPE_B">Équipe B</option>
                    <option value="POLYVALENT">Polyvalent</option>
                  </select>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Leaves & Permissions Tracking */}
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-[#131A26] erp-surface p-5 sm:p-6 space-y-5">
          <div>
            <h3 className="text-base font-semibold text-slate-900 dark:text-white flex items-center gap-2">
              <CalendarCheck2 className="w-4 h-4 text-amber-500" />
              <span>Suivi des congés, permissions & absences</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Toute demande approuvée met automatiquement à jour le planning hebdomadaire
            </p>
          </div>

          <form
            onSubmit={handleLeaveSubmit}
            className="rounded-xl bg-slate-50 dark:bg-[#0B0F17] erp-surface-sub p-4 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
          >
            <div className="sm:col-span-4">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Collaborateur
              </label>
              <select
                value={leaveWasherId}
                onChange={(e) => setLeaveWasherId(e.target.value)}
                className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-2.5 text-xs text-slate-900 dark:text-white"
              >
                {workspace.washers.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.fullName}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-4">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Type d’absence
              </label>
              <select
                value={leaveType}
                onChange={(e) => setLeaveType(e.target.value as LeaveType)}
                className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-2.5 text-xs text-slate-900 dark:text-white"
              >
                {(Object.keys(LEAVE_TYPE_LABELS) as LeaveType[]).map((lt) => (
                  <option key={lt} value={lt}>
                    {LEAVE_TYPE_LABELS[lt]}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Du
              </label>
              <input
                type="date"
                value={leaveStart}
                onChange={(e) => setLeaveStart(e.target.value)}
                className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-2 text-xs font-mono text-slate-900 dark:text-white"
                required
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] text-slate-500 dark:text-slate-400 mb-1">
                Au
              </label>
              <input
                type="date"
                value={leaveEnd}
                min={leaveStart}
                onChange={(e) => setLeaveEnd(e.target.value)}
                className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-2 text-xs font-mono text-slate-900 dark:text-white"
                required
              />
            </div>

            <div className="sm:col-span-8">
              <input
                type="text"
                value={leaveReason}
                onChange={(e) => setLeaveReason(e.target.value)}
                placeholder="Motif de la demande (ex: Congé annuel, démarche administrative...)"
                className="w-full min-h-[38px] rounded-xl bg-white dark:bg-[#131A26] erp-surface-sub px-3 text-xs text-slate-900 dark:text-white"
                required
              />
            </div>

            <div className="sm:col-span-4">
              <motion.button
                whileHover={BUTTON_HOVER}
                whileTap={BUTTON_TAP}
                type="submit"
                disabled={busy || !isOnline || !leaveWasherId}
                className="w-full min-h-[38px] px-3 rounded-xl bg-cyan-500 hover:bg-cyan-400 disabled:opacity-45 text-slate-950 text-xs font-semibold erp-cta-cyan inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Déposer demande</span>
              </motion.button>
            </div>
          </form>

          {workspace.leaveRequests.length === 0 ? (
            <div className="py-6 text-center text-xs text-slate-500 dark:text-slate-400">
              Aucune demande de congé enregistrée sur cette station.
            </div>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">
              {workspace.leaveRequests.map((lv) => {
                const washer = workspace.washers.find((w) => w.id === lv.washerId);
                return (
                  <div
                    key={lv.id}
                    className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900 dark:text-white">
                          {washer?.fullName ?? 'Collaborateur'}
                        </span>
                        <span className="text-slate-400">·</span>
                        <span className="text-slate-600 dark:text-slate-300">
                          {LEAVE_TYPE_LABELS[lv.leaveType]}
                        </span>
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5 flex flex-wrap items-center gap-1.5">
                        <Clock className="w-3 h-3 shrink-0" />
                        <span className="font-mono">
                          {lv.startDateISO} → {lv.endDateISO}
                        </span>
                        <span>·</span>
                        <span>{lv.reason}</span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {lv.status === 'EN_ATTENTE' && canManagePlanning ? (
                        <>
                          <button
                            type="button"
                            disabled={busy || !isOnline}
                            onClick={() => handleReviewLeave(lv.id, 'APPROUVE')}
                            className="min-h-[34px] px-3 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-45 text-slate-950 text-[11px] font-semibold cursor-pointer"
                          >
                            Approuver
                          </button>
                          <button
                            type="button"
                            disabled={busy || !isOnline}
                            onClick={() => handleReviewLeave(lv.id, 'REFUSE')}
                            className="min-h-[34px] px-3 rounded-lg border border-rose-500/35 text-rose-500 hover:bg-rose-500/10 disabled:opacity-45 text-[11px] font-semibold cursor-pointer"
                          >
                            Refuser
                          </button>
                        </>
                      ) : (
                        <span
                          className={`text-[11px] font-semibold ${
                            lv.status === 'APPROUVE'
                              ? 'text-emerald-500'
                              : lv.status === 'REFUSE'
                                ? 'text-rose-500'
                                : 'text-amber-500'
                          }`}
                        >
                          {lv.status === 'APPROUVE'
                            ? 'Approuvé'
                            : lv.status === 'REFUSE'
                              ? 'Refusé'
                              : 'En attente'}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};
