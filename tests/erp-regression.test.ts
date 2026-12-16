import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAnalyticsOverview } from '../src/server/analytics.ts';
import {
  assertTenantActive,
  canTransitionTicket,
  createInitialState,
  getTenantAndPlan,
  recalculateSessionFromLedger,
  updatePlanEntitlements,
} from '../src/server/store.ts';

test('Pilier 1: Grand livre irréversible recalcule le solde et préserve les entiers FCFA', () => {
  const state = createInitialState();
  const session = state.cashSessions.find(
    (s) => s.tenantId === 'tenant-lagunes' && s.stationId === 'st-cocody' && s.status === 'OUVERTE'
  );
  assert.ok(session, 'Une session ouverte doit exister pour Cocody');

  const beforeExpected = recalculateSessionFromLedger(session, state.cashLedger).expectedCashFCFA;
  assert.equal(Number.isInteger(beforeExpected), true);

  // Ajout d'un paiement espèces de 10 000 FCFA puis d'un remboursement compensatoire de 3 000 FCFA
  const now = new Date().toISOString();
  state.cashLedger.unshift(
    {
      id: 'led-test-pay',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      sessionId: session.id,
      entryType: 'PAYMENT_IN',
      direction: 'IN',
      amountFCFA: 10000,
      cashReceivedFCFA: 10000,
      changeReturnedFCFA: 0,
      reason: 'Test lavage',
      idempotencyKey: 'test-pay-key-1',
      operatorName: 'test@ci',
      createdAt: now,
    },
    {
      id: 'led-test-ref',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
      sessionId: session.id,
      entryType: 'REFUND_OUT',
      direction: 'OUT',
      amountFCFA: 3000,
      cashReceivedFCFA: 0,
      changeReturnedFCFA: 0,
      reason: 'Remboursement partiel test',
      parentEntryId: 'led-test-pay',
      idempotencyKey: 'test-ref-key-1',
      operatorName: 'test@ci',
      createdAt: now,
    }
  );

  const after = recalculateSessionFromLedger(session, state.cashLedger);
  assert.equal(after.expectedCashFCFA, beforeExpected + 7000);
});

test('Pilier 2: Isolation stricte multi-tenant et multi-stations (5 stations Lagunes vs Bouaké)', () => {
  const state = createInitialState();
  const lagunesStations = state.stations.filter((s) => s.tenantId === 'tenant-lagunes');
  const bouakeStations = state.stations.filter((s) => s.tenantId === 'tenant-bouake');

  assert.equal(lagunesStations.length, 5);
  assert.equal(bouakeStations.length, 1);

  const lagunesOverview = computeAnalyticsOverview(state, 'tenant-lagunes', 'ALL', '7d');
  const cocodyOverview = computeAnalyticsOverview(state, 'tenant-lagunes', 'st-cocody', '7d');
  const bouakeOverview = computeAnalyticsOverview(state, 'tenant-bouake', 'ALL', '7d');

  assert.equal(lagunesOverview.stationComparison.length, 5);
  assert.equal(bouakeOverview.stationComparison.length, 1);
  assert.ok(
    lagunesOverview.kpis.cashCollectedFCFA >= cocodyOverview.kpis.cashCollectedFCFA,
    'Le consolidé réseau doit inclure au moins le CA de Cocody'
  );
  assert.notEqual(
    lagunesOverview.kpis.cashCollectedFCFA,
    bouakeOverview.kpis.cashCollectedFCFA
  );
});

test('Pilier 3: Analytique autoritative recalculée exclusivement depuis les écritures validées', () => {
  const state = createInitialState();
  const before = computeAnalyticsOverview(state, 'tenant-lagunes', 'st-marcory', 'today');

  const session = state.cashSessions.find(
    (s) => s.stationId === 'st-marcory' && s.status === 'OUVERTE'
  )!;
  state.cashLedger.unshift({
    id: 'led-marcory-extra',
    tenantId: 'tenant-lagunes',
    stationId: 'st-marcory',
    sessionId: session.id,
    entryType: 'PAYMENT_IN',
    direction: 'IN',
    amountFCFA: 12000,
    cashReceivedFCFA: 15000,
    changeReturnedFCFA: 3000,
    reason: 'Encaissement test Marcory',
    idempotencyKey: 'marcory-key-1',
    operatorName: 'marcory@ci',
    createdAt: new Date().toISOString(),
  });

  const after = computeAnalyticsOverview(state, 'tenant-lagunes', 'st-marcory', 'today');
  assert.equal(after.kpis.cashCollectedFCFA, before.kpis.cashCollectedFCFA + 12000);
  assert.equal(after.kpis.netCashResultFCFA, before.kpis.netCashResultFCFA + 12000);
});

test('Pilier 4: Machine à états stricte empêche les doubles paiements et transitions invalides', () => {
  assert.equal(canTransitionTicket('EN_ATTENTE', 'EN_LAVAGE'), true);
  assert.equal(canTransitionTicket('PRET_A_ENCAISSER', 'PAYE_ESPECES'), true);
  assert.equal(canTransitionTicket('PAYE_ESPECES', 'PAYE_ESPECES'), false);
  assert.equal(canTransitionTicket('ANNULE', 'EN_LAVAGE'), false);
  assert.equal(canTransitionTicket('EN_ATTENTE', 'PAYE_ESPECES'), false);
});

import {
  aggregateBreakdowns,
  breakdownFCFA,
  roundAmountFCFA,
} from '../src/lib/cfaRounding.ts';
import {
  enqueueOfflineCashPayment,
  listOfflineCashQueue,
  removeOfflineQueueItem,
} from '../src/lib/offlineCashQueue.ts';
import type { WashTicket } from '../src/types/erp.ts';

test('Pilier 5: Entitlements SaaS centralisés et suspension de tenant', () => {
  const state = createInitialState();
  const { plan: initialPlan } = getTenantAndPlan(state, 'tenant-bouake');
  const updated = updatePlanEntitlements(state, initialPlan.code, 90000, {
    maxStations: 4,
    maxUsers: 25,
    allowCrossStationAnalytics: true,
    allowInventoryModule: true,
    allowLoyaltyCRM: true,
    allowCompensatingRefunds: true,
  });

  assert.equal(updated.monthlyPriceFCFA, 90000);
  assert.equal(updated.entitlements.maxStations, 4);

  const { plan } = getTenantAndPlan(state, 'tenant-bouake');
  assert.equal(plan.entitlements.maxStations, 4);
  assert.equal(plan.entitlements.allowCrossStationAnalytics, true);

  // Suspension immédiate du tenant
  const bouake = state.tenants.find((t) => t.id === 'tenant-bouake')!;
  bouake.status = 'SUSPENDED';
  assert.throws(() => assertTenantActive(state, 'tenant-bouake'), /suspendu/i);
});

test('Paie laveurs: Arrondi FCFA et décomposition exacte en billets et pièces BCEAO', () => {
  assert.equal(roundAmountFCFA(4230, 100, 'nearest'), 4200);
  assert.equal(roundAmountFCFA(4230, 100, 'up'), 4300);
  assert.equal(roundAmountFCFA(4230, 500, 'down'), 4000);
  assert.equal(roundAmountFCFA(4230, 250, 'up'), 4250);

  const b1 = breakdownFCFA(18850);
  const sumB1 = b1.items.reduce((s, item) => s + item.subtotalFCFA, 0) + b1.remainderFCFA;
  assert.equal(sumB1, 18850);
  assert.equal(b1.items[0]?.denom, 10000);

  const b2 = breakdownFCFA(3650);
  const agg = aggregateBreakdowns([b1, b2]);
  const sumAgg = agg.items.reduce((s, item) => s + item.subtotalFCFA, 0) + agg.remainderFCFA;
  assert.equal(sumAgg, 18850 + 3650);
});

test('PWA Offline Queue: Mise en file idempotente et blocage des doublons par ticketId', async () => {
  const sampleTicket: WashTicket = {
    id: 'tk-offline-test-1',
    tenantId: 'tenant-lagunes',
    stationId: 'st-cocody',
    ticketNumber: 'COC-999',
    licensePlate: 'AA-999-CI',
    vehicleModel: 'Toyota Corolla',
    category: 'BERLINE',
    clientName: 'Client Test',
    clientPhone: '+2250700000000',
    packageId: 'pkg-complet',
    packageName: 'Lavage Complet',
    extraOptions: [],
    basePriceFCFA: 5000,
    optionsPriceFCFA: 0,
    discountFCFA: 0,
    totalFCFA: 5000,
    washerCommissionFCFA: 1000,
    isLoyaltyFree: false,
    status: 'PRET_A_ENCAISSER',
    createdAt: new Date().toISOString(),
  };

  const ctx = {
    tenantId: 'tenant-lagunes',
    stationId: 'st-cocody',
    actorRole: 'CASHIER' as const,
    actorEmail: 'caisse@lagunesclean.ci',
  };

  const item = await enqueueOfflineCashPayment({
    ctx,
    ticket: sampleTicket,
    cashReceivedFCFA: 10000,
    idempotencyKey: 'offline-key-test-1',
  });

  assert.equal(item.status, 'PENDING');
  assert.equal(item.changeReturnedFCFA, 5000);

  await assert.rejects(
    () =>
      enqueueOfflineCashPayment({
        ctx,
        ticket: sampleTicket,
        cashReceivedFCFA: 5000,
        idempotencyKey: 'offline-key-test-2',
      }),
    /déjà en attente/i
  );

  const queued = await listOfflineCashQueue('tenant-lagunes');
  assert.equal(queued.some((q) => q.idempotencyKey === 'offline-key-test-1'), true);

  await removeOfflineQueueItem('offline-key-test-1');
});
