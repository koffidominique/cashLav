import type {
  AttendanceState,
  ERPState,
  ShiftType,
  StaffLeaveRequest,
  Washer,
  WeeklyShiftAssignment,
} from '../types/erp.ts';

export function isValidISODate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value || '')) return false;
  const date = new Date(`${value}T12:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function getMondayISO(dateInput: Date | string = new Date()): string {
  const d =
    typeof dateInput === 'string' ? new Date(`${dateInput.slice(0, 10)}T12:00:00.000Z`) : new Date(dateInput);
  const day = d.getUTCDay(); // 0=Sun..6=Sat
  const diffToMonday = day === 0 ? -6 : 1 - day;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  return d.toISOString().slice(0, 10);
}

export function addDaysISO(baseISO: string, days: number): string {
  const d = new Date(`${baseISO.slice(0, 10)}T12:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function buildWeekDates(weekStartISO: string): Array<{
  dayIndex: number;
  dateISO: string;
  shortDay: string;
  dayNumber: string;
}> {
  const shortDays = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
  const monday = getMondayISO(weekStartISO);
  return shortDays.map((shortDay, idx) => {
    const dateISO = addDaysISO(monday, idx);
    return {
      dayIndex: idx,
      dateISO,
      shortDay,
      dayNumber: dateISO.slice(8, 10),
    };
  });
}

export function getShiftDefaultWindow(shiftType: ShiftType): {
  startTime: string;
  endTime: string;
  defaultAttendance: AttendanceState;
} {
  switch (shiftType) {
    case 'MATIN':
      return { startTime: '07:00', endTime: '14:30', defaultAttendance: 'PLANIFIE' };
    case 'APRES_MIDI':
      return { startTime: '13:30', endTime: '21:00', defaultAttendance: 'PLANIFIE' };
    case 'JOURNEE':
      return { startTime: '08:00', endTime: '18:00', defaultAttendance: 'PLANIFIE' };
    case 'REPOS_HEBDO':
    case 'CONGE_ANNUEL':
      return { startTime: '00:00', endTime: '00:00', defaultAttendance: 'CONGE' };
    case 'ABSENCE_JUSTIFIEE':
    case 'ABSENCE_INJUSTIFIEE':
      return { startTime: '00:00', endTime: '00:00', defaultAttendance: 'ABSENT' };
  }
}

export function leaveTypeToShiftType(leaveType: StaffLeaveRequest['leaveType']): ShiftType {
  switch (leaveType) {
    case 'CONGE_ANNUEL':
      return 'CONGE_ANNUEL';
    case 'REPOS_COMPENSATEUR':
      return 'REPOS_HEBDO';
    case 'PERMISSION_EXCEPTIONNELLE':
    case 'MALADIE':
      return 'ABSENCE_JUSTIFIEE';
  }
}

export function applyLeaveToWeeklyShifts(
  state: ERPState,
  leave: StaffLeaveRequest,
  actorEmail: string
): number {
  if (leave.status !== 'APPROUVE') return 0;
  let updatedCount = 0;
  const shiftType = leaveTypeToShiftType(leave.leaveType);
  const startMs = new Date(`${leave.startDateISO}T00:00:00Z`).getTime();
  const endMs = new Date(`${leave.endDateISO}T00:00:00Z`).getTime();
  if (!Number.isFinite(startMs) || !Number.isFinite(endMs) || endMs < startMs) return 0;

  const nowIso = new Date().toISOString();
  const maxDays = 366;
  for (let offset = 0; offset < maxDays; offset++) {
    const curMs = startMs + offset * 86400 * 1000;
    if (curMs > endMs) break;
    const dateISO = new Date(curMs).toISOString().slice(0, 10);
    const weekStartISO = getMondayISO(dateISO);
    const dayIndex = Math.round(
      (new Date(`${dateISO}T12:00:00Z`).getTime() - new Date(`${weekStartISO}T12:00:00Z`).getTime()) /
        (86400 * 1000)
    );

    const existing = state.weeklyShifts.find(
      (s) =>
        s.tenantId === leave.tenantId &&
        s.stationId === leave.stationId &&
        s.washerId === leave.washerId &&
        s.dateISO === dateISO
    );

    if (existing) {
      existing.shiftType = shiftType;
      existing.attendance = 'CONGE';
      existing.checkInTime = undefined;
      existing.startTime = '00:00';
      existing.endTime = '00:00';
      existing.note = leave.reason;
      existing.updatedBy = actorEmail;
      existing.updatedAt = nowIso;
    } else {
      state.weeklyShifts.push({
        id: `sh-${leave.stationId}-${leave.washerId}-${dateISO}`,
        tenantId: leave.tenantId,
        stationId: leave.stationId,
        weekStartISO,
        dayIndex,
        dateISO,
        washerId: leave.washerId,
        shiftType,
        attendance: 'CONGE',
        startTime: '00:00',
        endTime: '00:00',
        note: leave.reason,
        updatedBy: actorEmail,
        updatedAt: nowIso,
      });
    }
    updatedCount += 1;
  }

  return updatedCount;
}

export function generateWeeklyRotationForStation(params: {
  tenantId: string;
  stationId: string;
  weekStartISO: string;
  washers: Washer[];
  approvedLeaves: StaffLeaveRequest[];
  mode: 'MATIN_SOIR_ALTERNE' | 'EQUIPE_CONTINU';
  actorEmail: string;
  todayISO?: string;
  simulateAttendance?: boolean;
}): WeeklyShiftAssignment[] {
  const weekDates = buildWeekDates(params.weekStartISO);
  const monday = weekDates[0].dateISO;
  const nowIso = new Date().toISOString();
  const todayISO = params.todayISO ?? new Date().toISOString().slice(0, 10);
  const generated: WeeklyShiftAssignment[] = [];

  params.washers.forEach((washer, idx) => {
    const restDayIndex = (idx + 6) % 7; // Staggered weekly rest day (e.g. Sun/Mon/Tue)
    const isGroupB = washer.rotationGroup === 'EQUIPE_B' || (washer.rotationGroup !== 'EQUIPE_A' && idx % 2 === 1);

    weekDates.forEach((day) => {
      const matchingLeave = params.approvedLeaves.find(
        (lv) =>
          lv.washerId === washer.id &&
          lv.status === 'APPROUVE' &&
          day.dateISO >= lv.startDateISO &&
          day.dateISO <= lv.endDateISO
      );

      let shiftType: ShiftType;
      let note: string | undefined;

      if (matchingLeave) {
        shiftType = leaveTypeToShiftType(matchingLeave.leaveType);
        note = matchingLeave.reason;
      } else if (day.dayIndex === restDayIndex) {
        shiftType = 'REPOS_HEBDO';
      } else if (params.mode === 'EQUIPE_CONTINU') {
        shiftType = washer.teamRole === 'CHEF_EQUIPE' ? 'JOURNEE' : isGroupB ? 'APRES_MIDI' : 'MATIN';
      } else {
        // MATIN_SOIR_ALTERNE: team leads cover JOURNEE or alternating priority; washers alternate Matin/Après-midi mid-week
        if (washer.teamRole === 'CHEF_EQUIPE') {
          shiftType = day.dayIndex < 3 ? 'MATIN' : day.dayIndex < 5 ? 'JOURNEE' : 'APRES_MIDI';
        } else {
          const firstHalfMorning = !isGroupB;
          const isMorning = day.dayIndex < 3 ? firstHalfMorning : !firstHalfMorning;
          shiftType = isMorning ? 'MATIN' : 'APRES_MIDI';
        }
      }

      const win = getShiftDefaultWindow(shiftType);
      let attendance: AttendanceState = win.defaultAttendance;
      let checkInTime: string | undefined;

      if (
        params.simulateAttendance &&
        day.dateISO <= todayISO &&
        shiftType !== 'REPOS_HEBDO' &&
        shiftType !== 'CONGE_ANNUEL' &&
        shiftType !== 'ABSENCE_JUSTIFIEE' &&
        shiftType !== 'ABSENCE_INJUSTIFIEE'
      ) {
        if (day.dayIndex === 1 && idx === 1) {
          attendance = 'EN_RETARD';
          checkInTime = shiftType === 'APRES_MIDI' ? '13:48' : '07:19';
        } else {
          attendance = 'PRESENT';
          checkInTime = win.startTime;
        }
      }

      generated.push({
        id: `sh-${params.stationId}-${washer.id}-${day.dateISO}`,
        tenantId: params.tenantId,
        stationId: params.stationId,
        weekStartISO: monday,
        dayIndex: day.dayIndex,
        dateISO: day.dateISO,
        washerId: washer.id,
        shiftType,
        attendance,
        startTime: win.startTime,
        endTime: win.endTime,
        checkInTime,
        note,
        updatedBy: params.actorEmail,
        updatedAt: nowIso,
      });
    });
  });

  return generated;
}
