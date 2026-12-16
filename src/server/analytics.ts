import type {
  AnalyticsOverview,
  ERPState,
  VehicleCategory,
} from '../types/erp.ts';
import { VEHICLE_CATEGORY_LABELS } from '../types/erp.ts';

function isWithinPeriod(isoDate: string, period: 'today' | '7d' | '30d', now: Date): boolean {
  const d = new Date(isoDate);
  if (period === 'today') {
    return d.toDateString() === now.toDateString();
  }
  const days = period === '7d' ? 7 : 30;
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - (days - 1));
  return d >= cutoff;
}

export function computeAnalyticsOverview(
  state: ERPState,
  tenantId: string,
  stationId: string | 'ALL',
  period: 'today' | '7d' | '30d',
  allowedStationIds?: string[]
): AnalyticsOverview {
  const now = new Date();
  const tenantStations = state.stations.filter((s) => s.tenantId === tenantId && (!allowedStationIds || allowedStationIds.includes(s.id)));
  const scope: 'station' | 'tenant' = stationId === 'ALL' ? 'tenant' : 'station';

  const matchesStation = (sid: string) => (stationId === 'ALL' ? (!allowedStationIds || allowedStationIds.includes(sid)) : sid === stationId && (!allowedStationIds || allowedStationIds.includes(sid)));

  const ledgerInPeriod = state.cashLedger.filter(
    (e) =>
      e.tenantId === tenantId &&
      matchesStation(e.stationId) &&
      isWithinPeriod(e.createdAt, period, now)
  );

  const paidTicketsInPeriod = state.tickets.filter(
    (t) =>
      t.tenantId === tenantId &&
      matchesStation(t.stationId) &&
      t.status === 'PAYE_ESPECES' &&
      t.paidAt &&
      isWithinPeriod(t.paidAt, period, now)
  );

  const consumptionsInPeriod = state.inventoryConsumptions.filter(
    (c) =>
      c.tenantId === tenantId &&
      matchesStation(c.stationId) &&
      isWithinPeriod(c.createdAt, period, now)
  );

  const generatedRevenueFCFA = paidTicketsInPeriod.reduce((sum, t) => sum + t.totalFCFA, 0);
  const cashCollectedFCFA = ledgerInPeriod
    .filter((e) => e.entryType === 'PAYMENT_IN')
    .reduce((sum, e) => sum + e.amountFCFA, 0);
  const refundedFCFA = ledgerInPeriod
    .filter((e) => e.entryType === 'REFUND_OUT')
    .reduce((sum, e) => sum + e.amountFCFA, 0);
  const expensesFCFA = ledgerInPeriod
    .filter((e) => e.entryType === 'EXPENSE_OUT')
    .reduce((sum, e) => sum + e.amountFCFA, 0);

  const netCashResultFCFA = cashCollectedFCFA - refundedFCFA - expensesFCFA;
  const washerCommissionsFCFA = paidTicketsInPeriod.reduce(
    (sum, t) => sum + t.washerCommissionFCFA,
    0
  );
  const consumablesCostFCFA = consumptionsInPeriod.reduce((sum, c) => sum + c.costFCFA, 0);
  const estimatedMarginFCFA =
    cashCollectedFCFA - refundedFCFA - expensesFCFA - washerCommissionsFCFA - consumablesCostFCFA;

  const scopedBays = state.bays.filter(
    (b) => b.tenantId === tenantId && matchesStation(b.stationId)
  );
  const scopedTickets = state.tickets.filter(
    (t) => t.tenantId === tenantId && matchesStation(t.stationId)
  );

  const openSessions = state.cashSessions.filter(
    (s) => s.tenantId === tenantId && matchesStation(s.stationId) && s.status === 'OUVERTE'
  );
  const openDrawerTheoreticalFCFA =
    openSessions.length > 0
      ? openSessions.reduce((sum, s) => sum + s.expectedCashFCFA, 0)
      : null;

  // Time series strictly from ledger & validated tickets
  const series: AnalyticsOverview['series'] = [];
  if (period === 'today') {
    for (let h = 8; h <= 19; h++) {
      const hourLedger = ledgerInPeriod.filter((e) => new Date(e.createdAt).getHours() === h);
      const hourTickets = paidTicketsInPeriod.filter((t) => new Date(t.paidAt!).getHours() === h);
      series.push({
        label: `${String(h).padStart(2, '0')}h`,
        cashInFCFA: hourLedger
          .filter((e) => e.entryType === 'PAYMENT_IN')
          .reduce((s, e) => s + e.amountFCFA, 0),
        refundsFCFA: hourLedger
          .filter((e) => e.entryType === 'REFUND_OUT')
          .reduce((s, e) => s + e.amountFCFA, 0),
        expensesFCFA: hourLedger
          .filter((e) => e.entryType === 'EXPENSE_OUT')
          .reduce((s, e) => s + e.amountFCFA, 0),
        washCount: hourTickets.length,
      });
    }
  } else {
    const numDays = period === '7d' ? 7 : 30;
    for (let i = numDays - 1; i >= 0; i--) {
      const target = new Date(now);
      target.setDate(now.getDate() - i);
      const dayStr = target.toDateString();
      const dayLedger = ledgerInPeriod.filter((e) => new Date(e.createdAt).toDateString() === dayStr);
      const dayTickets = paidTicketsInPeriod.filter(
        (t) => new Date(t.paidAt!).toDateString() === dayStr
      );
      const shortDay =
        period === '7d'
          ? i === 0
            ? 'Auj.'
            : target.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '')
          : `${target.getDate()}/${target.getMonth() + 1}`;
      series.push({
        label: shortDay.charAt(0).toUpperCase() + shortDay.slice(1),
        cashInFCFA: dayLedger
          .filter((e) => e.entryType === 'PAYMENT_IN')
          .reduce((s, e) => s + e.amountFCFA, 0),
        refundsFCFA: dayLedger
          .filter((e) => e.entryType === 'REFUND_OUT')
          .reduce((s, e) => s + e.amountFCFA, 0),
        expensesFCFA: dayLedger
          .filter((e) => e.entryType === 'EXPENSE_OUT')
          .reduce((s, e) => s + e.amountFCFA, 0),
        washCount: dayTickets.length,
      });
    }
  }

  // Dedicated daily revenue evolution series (7 or 30 days) always populated from full tenant/station ledger & paid tickets
  const dailyWindowDays = period === '30d' ? 30 : 7;
  const allScopedLedger = state.cashLedger.filter(
    (e) => e.tenantId === tenantId && matchesStation(e.stationId)
  );
  const allScopedPaidTickets = state.tickets.filter(
    (t) =>
      t.tenantId === tenantId &&
      matchesStation(t.stationId) &&
      t.status === 'PAYE_ESPECES' &&
      t.paidAt
  );

  const dailyRevenueSeries: AnalyticsOverview['dailyRevenueSeries'] = [];
  for (let i = dailyWindowDays - 1; i >= 0; i--) {
    const target = new Date(now);
    target.setHours(0, 0, 0, 0);
    target.setDate(target.getDate() - i);
    const dayStr = target.toDateString();
    const dayLedger = allScopedLedger.filter((e) => new Date(e.createdAt).toDateString() === dayStr);
    const dayTickets = allScopedPaidTickets.filter(
      (t) => new Date(t.paidAt!).toDateString() === dayStr
    );

    const grossRevenueFCFA = dayTickets.reduce((s, t) => s + t.totalFCFA, 0);
    const cashInFCFA = dayLedger
      .filter((e) => e.entryType === 'PAYMENT_IN')
      .reduce((s, e) => s + e.amountFCFA, 0);
    const refundsFCFA = dayLedger
      .filter((e) => e.entryType === 'REFUND_OUT')
      .reduce((s, e) => s + e.amountFCFA, 0);
    const expensesFCFA = dayLedger
      .filter((e) => e.entryType === 'EXPENSE_OUT')
      .reduce((s, e) => s + e.amountFCFA, 0);
    const washCount = dayTickets.length;

    const shortLabel =
      dailyWindowDays <= 7
        ? i === 0
          ? 'Auj.'
          : target.toLocaleDateString('fr-FR', { weekday: 'short', day: '2-digit' }).replace('.', '')
        : `${String(target.getDate()).padStart(2, '0')}/${String(target.getMonth() + 1).padStart(2, '0')}`;

    dailyRevenueSeries.push({
      dateISO: target.toISOString().slice(0, 10),
      label: shortLabel.charAt(0).toUpperCase() + shortLabel.slice(1),
      fullDate: target.toLocaleDateString('fr-FR', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
      }),
      grossRevenueFCFA,
      cashInFCFA,
      expensesFCFA,
      refundsFCFA,
      netRevenueFCFA: cashInFCFA - refundsFCFA - expensesFCFA,
      washCount,
      avgTicketFCFA: washCount > 0 ? Math.round(grossRevenueFCFA / washCount) : 0,
    });
  }

  // Category mix
  const cats: VehicleCategory[] = ['SUV_4X4', 'BERLINE', 'PICKUP', 'MINICAR', 'MOTO'];
  const categoryMix = cats
    .map((cat) => {
      const matching = paidTicketsInPeriod.filter((t) => t.category === cat);
      const revenueFCFA = matching.reduce((s, t) => s + t.totalFCFA, 0);
      return {
        category: cat,
        label: VEHICLE_CATEGORY_LABELS[cat],
        count: matching.length,
        revenueFCFA,
        sharePercent:
          generatedRevenueFCFA > 0 ? Math.round((revenueFCFA / generatedRevenueFCFA) * 100) : 0,
      };
    })
    .sort((a, b) => b.revenueFCFA - a.revenueFCFA);

  // Washer leaderboard
  const scopedWashers = state.washers.filter(
    (w) => w.tenantId === tenantId && matchesStation(w.stationId)
  );
  const washerLeaderboard = scopedWashers
    .map((w) => {
      const wTickets = paidTicketsInPeriod.filter((t) => t.washerId === w.id);
      const advancesFCFA = ledgerInPeriod
        .filter(
          (e) =>
            e.entryType === 'EXPENSE_OUT' &&
            e.expenseCategory === 'AVANCE_LAVEUR' &&
            e.washerId === w.id
        )
        .reduce((s, e) => s + e.amountFCFA, 0);
      const commissionsFCFA = wTickets.reduce((s, t) => s + t.washerCommissionFCFA, 0);
      const st = tenantStations.find((s) => s.id === w.stationId);
      return {
        washerId: w.id,
        fullName: w.fullName,
        stationName: st?.name ?? '',
        washCount: wTickets.length,
        generatedRevenueFCFA: wTickets.reduce((s, t) => s + t.totalFCFA, 0),
        commissionsFCFA,
        advancesFCFA,
        netPayableFCFA: commissionsFCFA - advancesFCFA,
      };
    })
    .sort((a, b) => b.generatedRevenueFCFA - a.generatedRevenueFCFA);

  // Cross-station comparison (all stations in tenant for selected period)
  const stationComparison = tenantStations.map((st) => {
    const stLedger = state.cashLedger.filter(
      (e) =>
        e.tenantId === tenantId &&
        e.stationId === st.id &&
        isWithinPeriod(e.createdAt, period, now)
    );
    const stTickets = state.tickets.filter(
      (t) =>
        t.tenantId === tenantId &&
        t.stationId === st.id &&
        t.status === 'PAYE_ESPECES' &&
        t.paidAt &&
        isWithinPeriod(t.paidAt, period, now)
    );
    const cashIn = stLedger
      .filter((e) => e.entryType === 'PAYMENT_IN')
      .reduce((s, e) => s + e.amountFCFA, 0);
    const refunds = stLedger
      .filter((e) => e.entryType === 'REFUND_OUT')
      .reduce((s, e) => s + e.amountFCFA, 0);
    const expenses = stLedger
      .filter((e) => e.entryType === 'EXPENSE_OUT')
      .reduce((s, e) => s + e.amountFCFA, 0);
    const stBays = state.bays.filter((b) => b.stationId === st.id);
    const stOpenSess = state.cashSessions.find(
      (s) => s.stationId === st.id && s.status === 'OUVERTE'
    );
    return {
      stationId: st.id,
      stationName: st.name,
      commune: st.commune,
      washCount: stTickets.length,
      cashInFCFA: cashIn,
      refundsFCFA: refunds,
      expensesFCFA: expenses,
      netCashFCFA: cashIn - refunds - expenses,
      activeBays: stBays.filter((b) => b.status === 'OCCUPEE').length,
      totalBays: stBays.length,
      drawerBalanceFCFA: stOpenSess ? stOpenSess.expectedCashFCFA : null,
      cashSessionOpen: Boolean(stOpenSess),
    };
  });

  return {
    scope,
    period,
    stationId: stationId === 'ALL' ? undefined : stationId,
    generatedAt: now.toISOString(),
    kpis: {
      generatedRevenueFCFA,
      cashCollectedFCFA,
      refundedFCFA,
      expensesFCFA,
      netCashResultFCFA,
      washerCommissionsFCFA,
      consumablesCostFCFA,
      estimatedMarginFCFA,
      paidTicketsCount: paidTicketsInPeriod.length,
      avgTicketFCFA:
        paidTicketsInPeriod.length > 0
          ? Math.round(generatedRevenueFCFA / paidTicketsInPeriod.length)
          : 0,
      activeBaysCount: scopedBays.filter((b) => b.status === 'OCCUPEE').length,
      totalBaysCount: scopedBays.length,
      waitingQueueCount: scopedTickets.filter((t) => t.status === 'EN_ATTENTE').length,
      readyToPayCount: scopedTickets.filter((t) => t.status === 'PRET_A_ENCAISSER').length,
      openDrawerTheoreticalFCFA,
    },
    series,
    dailyRevenueSeries,
    categoryMix,
    washerLeaderboard,
    stationComparison,
  };
}
