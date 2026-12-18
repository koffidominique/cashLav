export type BaySlaLevel = 'OK' | 'WARNING' | 'OVERDUE';

export interface BaySlaStatus {
  elapsedMinutes: number;
  expectedMinutes: number;
  remainingMinutes: number;
  overrunMinutes: number;
  progressPercent: number;
  level: BaySlaLevel;
  label: string;
}

export function formatBayTimer(iso?: string, nowMs = Date.now()): string {
  if (!iso) return '00:00';
  const sec = Math.max(0, Math.floor((nowMs - new Date(iso).getTime()) / 1000));
  return `${String(Math.floor(sec / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')}`;
}

export function computeBaySla(
  startedAtIso?: string,
  expectedDurationMinutes = 30,
  nowMs = Date.now(),
): BaySlaStatus {
  const safeExpected = Math.max(5, Math.round(expectedDurationMinutes || 30));
  if (!startedAtIso) {
    return {
      elapsedMinutes: 0,
      expectedMinutes: safeExpected,
      remainingMinutes: safeExpected,
      overrunMinutes: 0,
      progressPercent: 0,
      level: 'OK',
      label: `Cible ${safeExpected} min`,
    };
  }

  const elapsedMs = Math.max(0, nowMs - new Date(startedAtIso).getTime());
  const elapsedMinutes = Math.floor(elapsedMs / 60000);
  const overrunMinutes = Math.max(0, elapsedMinutes - safeExpected);
  const remainingMinutes = Math.max(0, safeExpected - elapsedMinutes);
  const progressPercent = Math.min(100, Math.round((elapsedMs / (safeExpected * 60000)) * 100));

  if (elapsedMinutes >= safeExpected) {
    return {
      elapsedMinutes,
      expectedMinutes: safeExpected,
      remainingMinutes: 0,
      overrunMinutes,
      progressPercent: 100,
      level: 'OVERDUE',
      label: overrunMinutes > 0 ? `Retard +${overrunMinutes} min` : 'Délai atteint',
    };
  }

  if (elapsedMinutes >= Math.floor(safeExpected * 0.85)) {
    return {
      elapsedMinutes,
      expectedMinutes: safeExpected,
      remainingMinutes,
      overrunMinutes: 0,
      progressPercent,
      level: 'WARNING',
      label: `Reste ${remainingMinutes} min`,
    };
  }

  return {
    elapsedMinutes,
    expectedMinutes: safeExpected,
    remainingMinutes,
    overrunMinutes: 0,
    progressPercent,
    level: 'OK',
    label: `Cible ${safeExpected} min`,
  };
}
