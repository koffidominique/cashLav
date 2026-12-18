import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { buildApp } from '../src/app.js';
import { createDatabase, type Database } from '../src/config/database.js';
import type { AppConfig } from '../src/config/env.js';
import { CashService } from '../src/modules/cash/cash-service.js';
import {
  allCashPermissions,
  authHeaders,
  cleanupCashIntegrationTenant,
  makeConfig,
  makeResolver,
  seedCashIntegrationTenant,
  stubNeonAuthClient,
  stubTokenVerifier,
} from './cash-integration-helpers.js';

const testUrl = process.env.CASH_TEST_DATABASE_URL;
const enabled = Boolean(testUrl) && process.env.RUN_CASH_INTEGRATION === '1';

describe.skipIf(!enabled)('cash integration', () => {
  let database: ReturnType<typeof createDatabase>;
  let db: Database;
  let service: CashService;
  let app: Awaited<ReturnType<typeof buildApp>>;
  let config: AppConfig;
  let routeTenant = '';
  let routeStation = '';
  let routeWasher = '';
  let routeTicket = '';
  const seededTenants: string[] = [];
  const seededPackages: string[] = [];

  beforeAll(async () => {
    process.env.DATABASE_URL = testUrl!;
    config = makeConfig(testUrl!);
    if (process.env.CASH_TEST_DRIVER === 'pg') {
      const pool = new pg.Pool({ connectionString: testUrl });
      database = { pool, db: drizzle(pool) } as unknown as ReturnType<typeof createDatabase>;
    } else {
      database = createDatabase(config);
    }
    db = database.db;
    service = new CashService(db);
    const route = await seedCashIntegrationTenant(db, seededTenants, seededPackages);
    routeTenant = route.tenant;
    routeStation = route.station;
    routeWasher = route.washerId;
    routeTicket = route.ticketId;
    app = await buildApp({
      config,
      database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier,
      memberships: makeResolver(routeTenant, [routeStation], allCashPermissions),
      neonAuthClient: stubNeonAuthClient,
      logger: false,
    });
  });

  afterAll(async () => {
    for (const tenant of seededTenants) await cleanupCashIntegrationTenant(db, tenant);
    for (const packageId of seededPackages) {
      try { await db.execute(sql`DELETE FROM service_packages WHERE id = ${packageId}`); } catch { /* shared */ }
    }
    await app.close();
    await database.pool.end();
  });

  it('opens, replays idempotency, pays with change, refunds, expenses, pays a washer and closes', async () => {
    const opened = await app.inject({
      method: 'POST', url: '/api/v1/app/cash/open',
      headers: authHeaders(routeTenant, routeStation, 'it-open'), payload: { openingFloatFCFA: 50000 },
    });
    expect(opened.statusCode).toBe(200);
    const replay = await app.inject({
      method: 'POST', url: '/api/v1/app/cash/open',
      headers: authHeaders(routeTenant, routeStation, 'it-open'), payload: { openingFloatFCFA: 50000 },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().sessionId).toBe(opened.json().sessionId);

    const payment = await app.inject({
      method: 'POST', url: '/api/v1/app/cash/payments',
      headers: authHeaders(routeTenant, routeStation, 'it-pay'), payload: { ticketId: routeTicket, cashReceivedFCFA: 7000 },
    });
    expect(payment.statusCode).toBe(200);
    expect(payment.json()).toMatchObject({ totalFCFA: 5000, cashReceivedFCFA: 7000, changeReturnedFCFA: 2000, commissionFCFA: 1500 });

    const refund = await app.inject({
      method: 'POST', url: '/api/v1/app/cash/refunds',
      headers: authHeaders(routeTenant, routeStation, 'it-refund'),
      payload: { parentEntryId: payment.json().ledgerEntryId, amountFCFA: 2000, reason: 'test' },
    });
    expect(refund.statusCode).toBe(200);

    const expense = await app.inject({
      method: 'POST', url: '/api/v1/app/cash/expenses',
      headers: authHeaders(routeTenant, routeStation, 'it-expense'),
      payload: { category: 'PRODUITS', description: 'test', amountFCFA: 1000 },
    });
    expect(expense.statusCode).toBe(200);

    const payout = await app.inject({
      method: 'POST', url: '/api/v1/app/cash/washer-payouts',
      headers: authHeaders(routeTenant, routeStation, 'it-payout'),
      payload: { payouts: [{ washerId: routeWasher, commissionSettledFCFA: 150, tipFromDrawerFCFA: 500 }] },
    });
    expect(payout.statusCode).toBe(200);
    expect(payout.json().totalPayoutsFCFA).toBe(650);

    const close = await app.inject({
      method: 'POST', url: '/api/v1/app/cash/close',
      headers: authHeaders(routeTenant, routeStation, 'it-close'), payload: { countedCashFCFA: 51350 },
    });
    expect(close.statusCode).toBe(200);
    expect(close.json()).toMatchObject({ expectedCashFCFA: 51350, declaredCashFCFA: 51350, varianceFCFA: 0 });

    const history = await app.inject({
      method: 'GET',
      url: '/api/v1/app/cash/closures-history?stationId=' + routeStation + '&dateFrom=2020-01-01&dateTo=9999-12-31',
      headers: authHeaders(routeTenant, routeStation),
    });
    expect(history.statusCode).toBe(200);
    expect(history.json().totals).toMatchObject({ expectedCashFCFA: 51350, countedCashFCFA: 51350, varianceFCFA: 0 });
    expect(history.json().items).toHaveLength(1);
    expect(history.json().items[0].entries).toHaveLength(5);
    expect(history.json().items[0].paidTicketsCount).toBe(1);

    const secondClose = await app.inject({
      method: 'POST', url: '/api/v1/app/cash/close',
      headers: authHeaders(routeTenant, routeStation, 'it-close-2'), payload: { countedCashFCFA: 52000 },
    });
    expect(secondClose.statusCode).toBe(409);
    expect(secondClose.json().code).toBe('CASH_SESSION_CLOSED');
  });

  it('rejects a refund above the paid amount and accepts a bounded refund', async () => {
    const ids = await seedCashIntegrationTenant(db, seededTenants, seededPackages);
    await service.open({ tenantId: ids.tenant, stationId: ids.station, openingFloatFCFA: 10000, operatorName: 'test', idempotencyKey: `r-${ids.tenant}` });
    const payment = await service.payment({
      tenantId: ids.tenant, stationId: ids.station, ticketId: ids.ticketId,
      cashReceivedFCFA: 5000, operatorName: 'test', idempotencyKey: `rp-${ids.tenant}`,
    });
    await expect(service.refund({
      tenantId: ids.tenant, stationId: ids.station, parentEntryId: payment.ledgerEntryId,
      amountFCFA: 6000, reason: 'too much', operatorName: 'test', idempotencyKey: `rr-${ids.tenant}`,
    })).rejects.toMatchObject({ statusCode: 409, code: 'REFUND_EXCEEDS_PAID' });
    const refund = await service.refund({
      tenantId: ids.tenant, stationId: ids.station, parentEntryId: payment.ledgerEntryId,
      amountFCFA: 2000, reason: 'partial', operatorName: 'test', idempotencyKey: `rr2-${ids.tenant}`,
    });
    expect(refund.amountFCFA).toBe(2000);
  });

  it('records a variance on close and rejects a second close', async () => {
    const ids = await seedCashIntegrationTenant(db, seededTenants, seededPackages);
    await service.open({ tenantId: ids.tenant, stationId: ids.station, openingFloatFCFA: 50000, operatorName: 'test', idempotencyKey: `v-${ids.tenant}` });
    const closed = await service.close({
      tenantId: ids.tenant, stationId: ids.station, countedCashFCFA: 51000,
      operatorName: 'test', idempotencyKey: `vc-${ids.tenant}`,
    });
    expect(closed.varianceFCFA).toBe(1000);
    await expect(service.close({
      tenantId: ids.tenant, stationId: ids.station, countedCashFCFA: 52000,
      operatorName: 'test', idempotencyKey: `vc2-${ids.tenant}`,
    })).rejects.toMatchObject({ statusCode: 409, code: 'CASH_SESSION_CLOSED' });
    const history = await service.history({
      tenantId: ids.tenant, stationId: ids.station, stationIds: [ids.station], role: 'OWNER',
      dateFrom: '2020-01-01', dateTo: '9999-12-31', onlyVariance: true,
    });
    expect(history.items).toHaveLength(1);
    expect(history.items[0].session.varianceFCFA).toBe(1000);
  });

  it('rejects an idempotency key reused with a different payload', async () => {
    const ids = await seedCashIntegrationTenant(db, seededTenants, seededPackages);
    await service.open({ tenantId: ids.tenant, stationId: ids.station, openingFloatFCFA: 50000, operatorName: 'test', idempotencyKey: `idem-${ids.tenant}` });
    const first = await service.payment({
      tenantId: ids.tenant, stationId: ids.station, ticketId: ids.ticketId,
      cashReceivedFCFA: 7000, operatorName: 'test', idempotencyKey: `idem-pay-${ids.tenant}`,
    });
    expect(first.changeReturnedFCFA).toBe(2000);
    await expect(service.payment({
      tenantId: ids.tenant, stationId: ids.station, ticketId: ids.ticketId,
      cashReceivedFCFA: 8000, operatorName: 'test', idempotencyKey: `idem-pay-${ids.tenant}`,
    })).rejects.toMatchObject({ statusCode: 409, code: 'IDEMPOTENCY_CONFLICT' });
  });

  it('denies a cross-station request at the route level', async () => {
    const ids = await seedCashIntegrationTenant(db, seededTenants, seededPackages);
    expect(ids.otherStation).toBeDefined();
    const crossApp = await buildApp({
      config,
      database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier,
      memberships: makeResolver(ids.tenant, [ids.station], allCashPermissions),
      neonAuthClient: stubNeonAuthClient,
      logger: false,
    });
    try {
      const response = await crossApp.inject({
        method: 'POST', url: '/api/v1/app/cash/payments',
        headers: authHeaders(ids.tenant, ids.otherStation!, 'cross'),
        payload: { ticketId: ids.otherTicket!, cashReceivedFCFA: 5000 },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe('STATION_MISMATCH');
    } finally {
      await crossApp.close();
    }
  });
});
