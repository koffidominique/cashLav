export interface AnalyticsQuery {
  tenantId: string;
  stationId?: string | undefined;
  stationParam?: string | undefined;
  period?: string | undefined;
}

export interface AnalyticsOverviewPayload {
  scope: "station" | "tenant";
  period: string;
  stationId?: string;
  generatedAt: string;
  kpis: {
    generatedRevenueFCFA: number;
    cashCollectedFCFA: number;
    refundedFCFA: number;
    expensesFCFA: number;
    netCashResultFCFA: number;
    washerCommissionsFCFA: number;
    estimatedMarginFCFA: number;
    paidTicketsCount: number;
    avgTicketFCFA: number;
    activeBaysCount: number;
    totalBaysCount: number;
    waitingQueueCount: number;
    readyToPayCount: number;
    openDrawerTheoreticalFCFA: number | null;
  };
  dailyRevenueSeries: Array<{
    dateISO: string;
    label: string;
    grossRevenueFCFA: number;
    washCount: number;
    netRevenueFCFA: number;
  }>;
  categoryMix: Array<{
    category: string | null;
    count: number;
    revenueFCFA: number;
    sharePercent: number;
  }>;
  washerLeaderboard: Array<{
    washerId: string;
    fullName: string;
    stationName: string;
    washCount: number;
    generatedRevenueFCFA: number;
    commissionsFCFA: number;
  }>;
  stationComparison: Array<{
    stationId: string;
    stationName: string;
    commune: string;
    washCount: number;
    cashInFCFA: number;
    totalBays: number;
    activeBays: number;
    cashSessionOpen: boolean;
  }>;
}

export class AnalyticsScopeError extends Error {}

export function toInt(value: unknown): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : 0;
}

export function formatDayLabel(dateISO: string): string {
  const [, month, day] = dateISO.split("-");
  return month && day ? `${day}/${month}` : dateISO;
}
