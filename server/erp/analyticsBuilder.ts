import type {
  AnalyticsOverview,
  CashClosureHistoryItem,
  CashClosuresHistoryResponse,
  ERPState,
  VehicleCategory,
} from '../../src/types/erp.ts';
import { todayISO } from './seedDefaults.ts';

const CATEGORIES: Array<{ cat: VehicleCategory; label: string }> = [
  { cat: 'BERLINE', label: 'Berline' },
  { cat: 'SUV_4X4', label: 'SUV / 4x4' },
  { cat: 'PICKUP', label: 'Pick-Up' },
  { cat: 'MOTO', label: 'Moto / Tricycle' },
  { cat: 'MINICAR', label: 'Minicar / Transport' },
];

export function buildAnalyticsOverview(
  state: ERPState,
  tenantId: string,
  stationParam: string,
  period: 'today' | '7d' | '30d',
): AnalyticsOverview {
  const isAll = stationParam === 'ALL';
  const days = period === 'today' ? 1 : period === '7d' ? 7 : 30;
  const cutoff = new Date();
  cutoff.setUTCHours(0, 0, 0, 0);
  cutoff.setUTCDate(cutoff.getUTCDate() - (days - 1));

  const tenantStations = state.stations.filter((s) => s.tenantId === tenantId);
  const stationFilter = isAll ? null : stationParam || tenantStations[0]?.id || null;
  const inScope = (sid: string) => !stationFilter || sid === stationFilter;

  const tickets = state.tickets.filter((t) => t.tenantId === tenantId && inScope(t.stationId) && new Date(t.createdAt) >= cutoff);
  const ledger = state.cashLedger.filter((l) => l.tenantId === tenantId && inScope(l.stationId) && new Date(l.createdAt) >= cutoff);
  const bays = state.bays.filter((b) => b.tenantId === tenantId && inScope(b.stationId));
  const openSessions = state.cashSessions.filter((cs) => cs.tenantId === tenantId && inScope(cs.stationId) && cs.status === 'OUVERTE');

  const activeTickets = tickets.filter((t) => t.status !== 'ANNULE');
  const paidTickets = tickets.filter((t) => t.status === 'PAYE_ESPECES');
  const generatedRevenueFCFA = activeTickets.reduce((s, t) => s + t.totalFCFA, 0);
  const cashCollectedFCFA = ledger.filter((l) => l.entryType === 'PAYMENT_IN').reduce((s, l) => s + l.amountFCFA, 0);
  const refundedFCFA = ledger.filter((l) => l.entryType === 'REFUND_OUT').reduce((s, l) => s + l.amountFCFA, 0);
  const expensesFCFA = ledger.filter((l) => l.entryType === 'EXPENSE_OUT').reduce((s, l) => s + l.amountFCFA, 0);
  const washerCommissionsFCFA = activeTickets.reduce((s, t) => s + t.washerCommissionFCFA, 0);
  const consumablesCostFCFA = state.inventoryConsumptions
    .filter((c) => c.tenantId === tenantId && inScope(c.stationId) && new Date(c.createdAt) >= cutoff)
    .reduce((s, c) => s + c.costFCFA, 0);

  const dailyRevenueSeries: AnalyticsOverview['dailyRevenueSeries'] = [];
  const series: AnalyticsOverview['series'] = [];
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date();
    d.setUTCHours(0, 0, 0, 0);
    d.setUTCDate(d.getUTCDate() - i);
    const dateISO = d.toISOString().slice(0, 10);
    const [, m, day] = dateISO.split('-');
    const label = `${day}/${m}`;
    const dayTickets = activeTickets.filter((t) => t.createdAt.slice(0, 10) === dateISO);
    const dayLedger = ledger.filter((l) => l.createdAt.slice(0, 10) === dateISO);
    const cashIn = dayLedger.filter((l) => l.entryType === 'PAYMENT_IN').reduce((s, l) => s + l.amountFCFA, 0);
    const refunds = dayLedger.filter((l) => l.entryType === 'REFUND_OUT').reduce((s, l) => s + l.amountFCFA, 0);
    const expenses = dayLedger.filter((l) => l.entryType === 'EXPENSE_OUT').reduce((s, l) => s + l.amountFCFA, 0);
    const gross = dayTickets.reduce((s, t) => s + t.totalFCFA, 0);
    const washCount = dayTickets.length;
    dailyRevenueSeries.push({
      dateISO, label, fullDate: dateISO, grossRevenueFCFA: gross, cashInFCFA: cashIn,
      expensesFCFA: expenses, refundsFCFA: refunds, netRevenueFCFA: cashIn - refunds - expenses,
      washCount, avgTicketFCFA: washCount > 0 ? Math.round(gross / washCount) : 0,
    });
    series.push({ label, cashInFCFA: cashIn, refundsFCFA: refunds, expensesFCFA: expenses, washCount });
  }

  const categoryMix = CATEGORIES.map(({ cat, label }) => {
    const matching = activeTickets.filter((t) => t.category === cat);
    const revenueFCFA = matching.reduce((s, t) => s + t.totalFCFA, 0);
    return {
      category: cat, label, count: matching.length, revenueFCFA,
      sharePercent: generatedRevenueFCFA > 0 ? Math.round((revenueFCFA / generatedRevenueFCFA) * 100) : 0,
    };
  }).filter((c) => c.count > 0);

  const washerLeaderboard = state.washers
    .filter((w) => w.tenantId === tenantId && inScope(w.stationId))
    .map((w) => {
      const wTickets = activeTickets.filter((t) => t.washerId === w.id);
      const st = tenantStations.find((s) => s.id === w.stationId);
      const advancesFCFA = ledger.filter((l) => l.washerId === w.id && l.entryType === 'EXPENSE_OUT').reduce((s, l) => s + l.amountFCFA, 0);
      const commissionsFCFA = wTickets.reduce((s, t) => s + t.washerCommissionFCFA, 0);
      return {
        washerId: w.id, fullName: w.fullName, stationName: st?.name ?? '', washCount: wTickets.length,
        generatedRevenueFCFA: wTickets.reduce((s, t) => s + t.totalFCFA, 0),
        commissionsFCFA, advancesFCFA, netPayableFCFA: Math.max(0, commissionsFCFA - advancesFCFA),
      };
    })
    .sort((a, b) => b.generatedRevenueFCFA - a.generatedRevenueFCFA);

  const stationComparison = tenantStations
    .filter((s) => inScope(s.id))
    .map((st) => {
      const stTickets = activeTickets.filter((t) => t.stationId === st.id);
      const stLedger = ledger.filter((l) => l.stationId === st.id);
      const stBays = state.bays.filter((b) => b.stationId === st.id);
      const stOpen = state.cashSessions.find((cs) => cs.stationId === st.id && cs.status === 'OUVERTE');
      const cashInFCFA = stLedger.filter((l) => l.entryType === 'PAYMENT_IN').reduce((s, l) => s + l.amountFCFA, 0);
      const stRefunds = stLedger.filter((l) => l.entryType === 'REFUND_OUT').reduce((s, l) => s + l.amountFCFA, 0);
      const stExpenses = stLedger.filter((l) => l.entryType === 'EXPENSE_OUT').reduce((s, l) => s + l.amountFCFA, 0);
      return {
        stationId: st.id, stationName: st.name, commune: st.commune, washCount: stTickets.length,
        cashInFCFA, refundsFCFA: stRefunds, expensesFCFA: stExpenses, netCashFCFA: cashInFCFA - stRefunds - stExpenses,
        activeBays: stBays.filter((b) => b.status === 'OCCUPEE').length, totalBays: stBays.length,
        drawerBalanceFCFA: stOpen ? stOpen.expectedCashFCFA : null, cashSessionOpen: Boolean(stOpen),
      };
    });

  return {
    scope: isAll ? 'tenant' : 'station',
    period,
    stationId: stationFilter ?? undefined,
    generatedAt: new Date().toISOString(),
    kpis: {
      generatedRevenueFCFA, cashCollectedFCFA, refundedFCFA, expensesFCFA,
      netCashResultFCFA: cashCollectedFCFA - refundedFCFA - expensesFCFA,
      washerCommissionsFCFA, consumablesCostFCFA,
      estimatedMarginFCFA: cashCollectedFCFA - refundedFCFA - washerCommissionsFCFA - consumablesCostFCFA,
      paidTicketsCount: paidTickets.length,
      avgTicketFCFA: paidTickets.length > 0 ? Math.round(cashCollectedFCFA / paidTickets.length) : 0,
      activeBaysCount: bays.filter((b) => b.status === 'OCCUPEE').length,
      totalBaysCount: bays.length,
      waitingQueueCount: tickets.filter((t) => t.status === 'EN_ATTENTE').length,
      readyToPayCount: tickets.filter((t) => t.status === 'PRET_A_ENCAISSER').length,
      openDrawerTheoreticalFCFA: openSessions.length > 0 ? openSessions.reduce((s, cs) => s + cs.expectedCashFCFA, 0) : null,
    },
    series, dailyRevenueSeries, categoryMix, washerLeaderboard, stationComparison,
  };
}

export function buildClosuresHistoryResponse(
  state: ERPState,
  tenantId: string,
  stationParam: string,
  statusFilter: string,
  onlyVariance: boolean,
  dateFrom?: string,
  dateTo?: string,
): CashClosuresHistoryResponse {
  const scope = stationParam === 'ALL' ? 'ALL' : 'station';
  const sessions = state.cashSessions.filter((cs) => {
    if (cs.tenantId !== tenantId) return false;
    if (scope !== 'ALL' && cs.stationId !== stationParam) return false;
    if (statusFilter !== 'ALL' && cs.status !== statusFilter) return false;
    if (onlyVariance && (!cs.varianceFCFA || cs.varianceFCFA === 0)) return false;
    return true;
  });

  const items: CashClosureHistoryItem[] = sessions.map((session) => {
    const st = state.stations.find((s) => s.id === session.stationId);
    const entries = state.cashLedger.filter((l) => l.sessionId === session.id);
    return {
      session,
      stationName: st?.name ?? 'Station',
      stationCode: st?.code ?? '',
      commune: st?.commune ?? '',
      paidTicketsCount: entries.filter((e) => e.entryType === 'PAYMENT_IN').length,
      entriesCount: entries.length,
      entries,
    };
  });

  return {
    scope,
    dateFrom: dateFrom || todayISO(),
    dateTo: dateTo || todayISO(),
    totals: {
      sessionsCount: items.length,
      closedCount: items.filter((i) => i.session.status === 'CLOTUREE').length,
      openingFloatFCFA: items.reduce((s, i) => s + i.session.openingFloatFCFA, 0),
      totalCashInFCFA: items.reduce((s, i) => s + i.session.totalCashInFCFA, 0),
      totalCashOutFCFA: items.reduce((s, i) => s + i.session.totalCashOutFCFA, 0),
      totalRefundsFCFA: items.reduce((s, i) => s + i.session.totalRefundsFCFA, 0),
      expectedCashFCFA: items.reduce((s, i) => s + i.session.expectedCashFCFA, 0),
      countedCashFCFA: items.reduce((s, i) => s + (i.session.countedCashFCFA ?? 0), 0),
      varianceFCFA: items.reduce((s, i) => s + (i.session.varianceFCFA ?? 0), 0),
    },
    items,
  };
}
