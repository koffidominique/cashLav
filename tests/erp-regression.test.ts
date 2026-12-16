import assert from 'node:assert/strict';
import test from 'node:test';
import { computeAnalyticsOverview } from '../src/server/analytics.ts';
import {
  assertTenantActive,
  canTransitionTicket,
  computeCashClosuresHistory,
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
import { evaluateInventoryItem } from '../src/hooks/useStockAlerts.ts';
import { buildPrimordialPowerUps } from '../src/components/VerticalPowerUpDock.tsx';
import { buildClosuresCSVContent } from '../src/lib/receiptExport.ts';
import type { InventoryItem, WashTicket, WorkspaceSnapshot } from '../src/types/erp.ts';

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

test('Alertes Stocks: Détection CRITIQUE et URGENT pour shampoing auto et microfibres', () => {
  const shampooNominal: InventoryItem = {
    id: 'inv-shampoo-test',
    tenantId: 'tenant-lagunes',
    stationId: 'st-cocody',
    name: 'Shampoing Auto Mousse Active',
    sku: 'SHAMPOO',
    unit: 'L',
    quantityMilli: 12000,
    minThresholdMilli: 5000,
    unitCostFCFA: 1800,
    updatedAt: '2026-12-16T08:00:00.000Z',
  };
  const evalNominal = evaluateInventoryItem(shampooNominal);
  assert.equal(evalNominal.isCritical, false);
  assert.equal(evalNominal.severity, 'NOMINAL');
  assert.equal(evalNominal.isPriorityProduct, true);

  const shampooCritique = evaluateInventoryItem({ ...shampooNominal, quantityMilli: 4800 });
  assert.equal(shampooCritique.isCritical, true);
  assert.equal(shampooCritique.isUrgent, false);
  assert.equal(shampooCritique.severity, 'CRITIQUE');

  const shampooUrgent = evaluateInventoryItem({ ...shampooNominal, quantityMilli: 3000 });
  assert.equal(shampooUrgent.isCritical, true);
  assert.equal(shampooUrgent.isUrgent, true);
  assert.equal(shampooUrgent.severity, 'URGENT');

  const microItem: InventoryItem = {
    id: 'inv-micro-test',
    tenantId: 'tenant-lagunes',
    stationId: 'st-cocody',
    name: 'Chiffons Microfibres Pro',
    sku: 'MICRO',
    unit: 'u',
    quantityMilli: 12000,
    minThresholdMilli: 12000,
    unitCostFCFA: 900,
    updatedAt: '2026-12-16T08:00:00.000Z',
  };
  const microAtThreshold = evaluateInventoryItem(microItem);
  assert.equal(microAtThreshold.isCritical, true);
  assert.equal(microAtThreshold.isPriorityProduct, true);
  assert.equal(microAtThreshold.severity, 'CRITIQUE');

  const microZero = evaluateInventoryItem({ ...microItem, quantityMilli: 0 });
  assert.equal(microZero.isUrgent, true);
  assert.equal(microZero.severity, 'URGENT');
  assert.equal(microZero.shortageMilli, 12000);
});

test('Power-Up Vertical: Les 6 services primordiaux déclenchent les actions réelles de la station', () => {
  const state = createInitialState();
  const tenant = state.tenants.find((t) => t.id === 'tenant-lagunes')!;
  const plan = state.plans.find((p) => p.code === tenant.planCode)!;
  const stationId = 'st-cocody';
  const ws: WorkspaceSnapshot = {
    tenant,
    plan,
    stations: state.stations.filter((s) => s.tenantId === tenant.id),
    activeStationId: stationId,
    bays: state.bays.filter((b) => b.stationId === stationId),
    packages: state.packages,
    options: state.options,
    washers: state.washers.filter((w) => w.stationId === stationId),
    tickets: state.tickets.filter((t) => t.stationId === stationId),
    cashSessions: state.cashSessions.filter((c) => c.stationId === stationId),
    cashLedger: state.cashLedger.filter((l) => l.stationId === stationId),
    inventory: state.inventory.filter((i) => i.stationId === stationId),
    customers: state.customers.filter((c) => c.tenantId === tenant.id),
    smsConfig: state.smsConfigs.find((c) => c.tenantId === tenant.id)!,
    smsLogs: state.smsLogs.filter((m) => m.tenantId === tenant.id && m.stationId === stationId),
    weeklyShifts: state.weeklyShifts.filter((s) => s.tenantId === tenant.id && s.stationId === stationId),
    leaveRequests: state.leaveRequests.filter((l) => l.tenantId === tenant.id && l.stationId === stationId),
  };

  let quickPkg: string | undefined;
  let navTarget: string | undefined;
  let checkedOutId: string | undefined;
  let receiptRef: string | undefined;

  const items = buildPrimordialPowerUps({
    workspace: ws,
    activeTab: 'dashboard',
    criticalStockCount: 1,
    isOnline: true,
    onQuickTicket: (pkg) => {
      quickPkg = pkg;
    },
    onOpenCheckout: (t) => {
      checkedOutId = t.id;
    },
    onOpenReceipt: (doc) => {
      receiptRef = doc.reference;
    },
    onNavigate: (tab) => {
      navTarget = tab;
    },
  });

  assert.equal(items.length, 6);
  assert.deepEqual(
    items.map((i) => i.id),
    ['express', 'bays', 'cash', 'washers', 'inventory', 'receipt']
  );

  items[0].onTrigger();
  assert.equal(quickPkg, 'pkg-express');

  items[4].onTrigger();
  assert.equal(navTarget, 'inventory');
  assert.equal(items[4].badgeCount, 1);

  navTarget = undefined;
  items[2].onTrigger();
  assert.ok(Boolean(checkedOutId) || String(navTarget) === 'cash');

  navTarget = undefined;
  items[5].onTrigger();
  assert.ok(Boolean(receiptRef) || String(navTarget) === 'cash');
});

test('Clôtures passées: Filtrage par date, écart caisse, réconciliation grand livre et export CSV gérant', () => {
  const state = createInitialState();

  const allClosed = computeCashClosuresHistory(state, {
    tenantId: 'tenant-lagunes',
    stationScope: 'ALL',
    statusFilter: 'CLOTUREE',
  });
  assert.ok(allClosed.items.length >= 9, 'Au moins 9 clôtures Z archivées doivent exister pour Lagunes');
  assert.equal(allClosed.totals.closedCount, allClosed.items.length);

  // Vérification réconciliation stricte des totaux
  const sumCashIn = allClosed.items.reduce((sum, item) => sum + item.session.totalCashInFCFA, 0);
  const sumVariance = allClosed.items.reduce((sum, item) => sum + (item.session.varianceFCFA ?? 0), 0);
  assert.equal(allClosed.totals.totalCashInFCFA, sumCashIn);
  assert.equal(allClosed.totals.varianceFCFA, sumVariance);

  // Filtrage par plage de dates (J-3 à J-1 uniquement)
  const d3 = new Date();
  d3.setDate(d3.getDate() - 3);
  const d1 = new Date();
  d1.setDate(d1.getDate() - 1);
  const dateFrom = d3.toISOString().slice(0, 10);
  const dateTo = d1.toISOString().slice(0, 10);

  const rangeFiltered = computeCashClosuresHistory(state, {
    tenantId: 'tenant-lagunes',
    stationScope: 'st-cocody',
    dateFrom,
    dateTo,
    statusFilter: 'CLOTUREE',
  });
  assert.equal(rangeFiltered.items.length, 3);
  for (const item of rangeFiltered.items) {
    assert.equal(item.session.stationId, 'st-cocody');
    const refDay = (item.session.closedAt ?? item.session.openedAt).slice(0, 10);
    assert.ok(refDay >= dateFrom && refDay <= dateTo);
  }

  // Filtrage des écarts uniquement
  const varianceOnly = computeCashClosuresHistory(state, {
    tenantId: 'tenant-lagunes',
    stationScope: 'ALL',
    statusFilter: 'CLOTUREE',
    onlyVariance: true,
  });
  assert.ok(varianceOnly.items.length >= 1);
  assert.equal(
    varianceOnly.items.every((item) => (item.session.varianceFCFA ?? 0) !== 0),
    true
  );

  // Export CSV gérant avec BOM UTF-8, séparateur ';' et ligne TOTAL PERIODE
  const csv = buildClosuresCSVContent(allClosed);
  assert.equal(csv.startsWith('\uFEFF'), true);
  assert.equal(csv.includes(';'), true);
  assert.equal(csv.includes('TOTAL PERIODE'), true);
  assert.equal(csv.includes(String(allClosed.totals.totalCashInFCFA)), true);
});


// ============================================================
// Mobile First — directive non négociable
// ============================================================

import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
const readSrc = (p: string) => readFileSync(join(repoRoot, p), 'utf8');

test('Mobile First: navigation inférieure fixe, sombre par défaut et 320px sans débordement', () => {
  const appTsx = readSrc('src/App.tsx');
  const navTsx = readSrc('src/components/MobileBottomNav.tsx');
  const css = readSrc('src/index.css');
  const html = readSrc('index.html');

  // Navigation inférieure dédiée au mobile, rendue uniquement en mobile
  assert.ok(existsSync(join(repoRoot, 'src/components/MobileBottomNav.tsx')), 'MobileBottomNav doit exister');
  assert.ok(/isMobile && \(\s*<MobileBottomNav/.test(appTsx.replace(/\n/g, ' ')), 'La nav inférieure doit être rendue conditionnellement en mobile');
  assert.ok(navTsx.includes('fixed bottom-0'), 'La nav mobile doit être fixée en bas');
  assert.ok(navTsx.includes('pb-safe'), 'La nav mobile doit respecter la safe-area iOS (home indicator)');
  assert.ok(navTsx.includes('min-h-[44px]'), 'Chaque onglet mobile doit atteindre 44px (cible tactile)');

  // Contenu principal dégagé de la nav fixe sur mobile uniquement
  assert.ok(css.includes('pb-mobile-nav-safe'), 'CSS: espace réservé à la nav inférieure');
  assert.ok(css.includes('@media (max-width: 1023px)'), 'CSS: réserve nav mobile uniquement < 1024px');
  assert.ok(css.includes('safe-area-inset-bottom'), 'CSS: safe-area iOS exploitée');

  // Pas de débordement horizontal à 320px
  assert.ok(css.includes('overflow-x: hidden'), 'CSS: aucun débordement horizontal');

  // Sombre par défaut (fallback sombre si aucune préférence enregistrée)
  assert.ok(/saved \? saved === 'dark' : true/.test(appTsx), 'Le thème sombre doit être le défaut');

  // Vues mobiles dédiées et flow mobile de création de commande
  for (const c of ['MobileDashboardView', 'MobileCashRegister', 'MobilePlanningView', 'MobileNewTicketFlow']) {
    assert.ok(appTsx.includes(c), `${c} doit être câblé dans App.tsx`);
    assert.ok(existsSync(join(repoRoot, `src/components/${c}.tsx`)), `${c}.tsx doit exister`);
  }

  // Meta viewport present (base 320px + PWA)
  assert.ok(html.includes('width=device-width, initial-scale=1'), 'index.html: meta viewport requis');
});

// ============================================================
// P2 — Responsive mobile : planning mobile sans état statique
// ============================================================

test('Responsive: la vue planning mobile rend les missions réelles (aucun état statique)', () => {
  const planning = readSrc('src/components/MobilePlanningView.tsx');

  // Les missions proviennent des données du workspace (tickets affectés), pas d'un placeholder constant
  assert.ok(planning.includes('workspace.tickets.filter'), 'Les missions du jour doivent être dérivées de workspace.tickets');
  assert.ok(planning.includes('missions.length === 0'), 'Un état vide conditionnel doit exister');
  assert.ok(!/Aucune mission planifiée aujourd’hui/.test(planning), 'Le libellé statique historique doit avoir disparu');

  // Le pointage réel (shifts du jour) est également exploité
  assert.ok(planning.includes('weeklyShifts.filter'), 'Le pointage weeklyShifts doit être affiché');

  // Cibles tactiles 44px et labels français présents
  assert.ok(planning.includes('px-3.5'), 'Cartes missions avec padding tactile');

  // Aucun débordement horizontal: pas de largeur fixe > 320px dans le composant
  assert.ok(!/w-\[\d{3,}px\]/.test(planning), 'Aucune largeur fixe dépassant 320px');

  // La nav mobile limite déjà l'overflow au niveau app (test précédent) ; on
  // confirme que le planning n'introduit pas de tableau large non scrollable.
  assert.ok(!planning.includes('<table'), 'Pas de tableau desktop dans la vue mobile');
});

// ============================================================
// P3 — Données locales sensibles : TTL cache + purge file offline
// ============================================================

test('Confidentialité: cache workspace TTL 24h et purge à la déconnexion', () => {
  const api = readSrc('src/lib/api.ts');
  const auth = readSrc('src/lib/auth.ts');

  // TTL explicite de 24 h sur le cache workspace
  assert.ok(api.includes('CACHE_TTL_MS'), 'TTL du cache doit être déclaré');
  assert.ok(/24 \* 60 \* 60 \* 1000/.test(api), 'TTL = 24 h');
  assert.ok(api.includes('storedAt'), 'Horodatage de conservation requis');
  assert.ok(api.includes('clearWorkspaceCache'), 'Fonction de purge globale du cache');

  // Déconnexion = purge par préfixe (couvre tous les comptes/entreprises)
  assert.ok(
    /startsWith\('washflow_workspace_cache_v2_'\)/.test(auth),
    'clearAuth doit purger tout le cache workspace par préfixe'
  );
});

test('Confidentialité: la file hors ligne purge SYNCED (24h) et CONFLICT (7j)', () => {
  const q = readSrc('src/lib/offlineCashQueue.ts');
  assert.ok(/SYNCED_TTL_MS = 24 \* 60 \* 60 \* 1000/.test(q), 'TTL SYNCED = 24 h');
  assert.ok(/CONFLICT_TTL_MS = 7 \* 24 \* 60 \* 60 \* 1000/.test(q), 'TTL CONFLICT = 7 jours');
  assert.ok(q.includes('purgeExpiredOfflineItems'), 'Purge automatique à la lecture');
  // La lecture de la file déclenche la purge
  assert.ok(
    /listOfflineCashQueue[\s\S]*?await purgeExpiredOfflineItems\(\)/.test(q),
    'listOfflineCashQueue doit purger avant de lister'
  );
});
