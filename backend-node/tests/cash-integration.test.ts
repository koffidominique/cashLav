import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { sql } from 'drizzle-orm';
import { buildApp } from '../src/app.js';
import { createDatabase, type Database } from '../src/config/database.js';
import type { AppConfig } from '../src/config/env.js';
import { CashService } from '../src/modules/cash/cash-service.js';
import { AuthenticationError } from '../src/modules/auth/token-verifier.js';
import type { ActiveMembership, MembershipResolver } from '../src/modules/auth/membership-repository.js';
import type { NeonAuthClient } from '../src/modules/auth/neon-auth-client.js';

const testUrl = process.env.CASH_TEST_DATABASE_URL;
const enabled = Boolean(testUrl) && process.env.RUN_CASH_INTEGRATION === '1';

describe.skipIf(!enabled)('cash integration', () => {
  let database: ReturnType<typeof createDatabase>;
  let db: Database;
  let service: CashService;
  let app: Awaited<ReturnType<typeof buildApp>>;
  const config = {
    NODE_ENV: 'test',
    LOG_LEVEL: 'silent',
    FRONTEND_URL: 'http://localhost:5173',
    DATABASE_URL: testUrl,
  } as unknown as AppConfig;
  const tokenVerifier = {
    verify: async (token: string) => {
      if (token !== 'test-token') throw new AuthenticationError();
      return { subject: 'cash-user', email: 'cash@example.invalid', expiresAt: 2_000_000_000 };
    },
  };
  const neonAuthClient = {
    health: async () => ({ configured: true, emailActionsReady: true, signupReady: true }),
    login: async () => { throw new Error('unused'); },
    signup: async () => { throw new Error('unused'); },
    refresh: async () => { throw new Error('unused'); },
    recover: async () => ({ message: '' }),
    resetPassword: async () => undefined,
    logout: async () => undefined,
  } as unknown as NeonAuthClient;

  let routeTenant = '';
  let routeStation = '';
  let routePackage = '';
  let routeWasher = '';
  let routeTicket = '';
  let routeOtherStation = '';
  let routeOtherTicket = '';
  const seededTenants: string[] = [];
  const seededPackages: string[] = [];

  const resolver = (stationIds: string[], permissions: string[]): MembershipResolver => ({
    listActiveMemberships: async (): Promise<ActiveMembership[]> => [{
      tenantId: routeTenant,
      stationIds,
      role: 'CASHIER',
      permissions: permissions as ActiveMembership['permissions'],
    }],
  });

  const allCashPermissions = [
    'cash.open', 'cash.collect', 'cash.refund', 'cash.expense.create',
    'cash.close', 'cash.view', 'cash.payout',
  ];

  const seed = async (): Promise<{ tenant: string; station: string; packageId: string; washerId: string; ticketId: string; otherStation?: string; otherTicket?: string }> => {
    const tenant = randomUUID();
    const station = randomUUID();
    const packageId = `itest-${Date.now()}-${seededTenants.length}`;
    const washerId = randomUUID();
    const ticketId = randomUUID();
    seededTenants.push(tenant);
    seededPackages.push(packageId);
    await db.execute(sql`INSERT INTO tenants (id, name, status) VALUES (${tenant}, 'Cash Integration', 'ACTIVE')`);
    await db.execute(sql`INSERT INTO stations (id, tenant_id, name, address, is_active) VALUES (${station}, ${tenant}, 'Cash Station', 'Abidjan', true)`);
    await db.execute(sql`INSERT INTO service_packages (id, name, commission_rate, prices_fcfa) VALUES (${packageId}, 'Integration', 30, '{"BERLINE": 5000}'::jsonb)`);
    await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washerId}, ${tenant}, ${station}, 'Integration Washer')`);
    await db.execute(sql`INSERT INTO wash_tickets (id, tenant_id, station_id, ticket_number, category, package_id, package_name, base_price_fcfa, total_fcfa, status) VALUES (${ticketId}, ${tenant}, ${station}, ${`IT-${Date.now()}-${ticketId}`}, 'BERLINE', ${packageId}, 'Integration', 5000, 5000, 'EN_ATTENTE')`);
    let otherStation: string | undefined;
    let otherTicket: string | undefined;
    if (process.env.CASH_INTEGRATION_OTHER_STATION === '1') {
      otherStation = randomUUID();
      otherTicket = randomUUID();
      await db.execute(sql`INSERT INTO stations (id, tenant_id, name, is_active) VALUES (${otherStation}, ${tenant}, 'Other Station', true)`);
      await db.execute(sql`INSERT INTO wash_tickets (id, tenant_id, station_id, ticket_number, category, package_id, package_name, base_price_fcfa, total_fcfa, status) VALUES (${otherTicket}, ${tenant}, ${otherStation}, ${`IT-OTHER-${Date.now()}-${otherTicket}`}, 'BERLINE', ${packageId}, 'Integration', 5000, 5000, 'EN_ATTENTE')`);
    }
    return { tenant, station, packageId, washerId, ticketId, otherStation, otherTicket };
  };

  const headers = (tenant: string, station: string, key?: string) => ({
    authorization: 'Bearer test-token',
    'x-tenant-id': tenant,
    'x-station-id': station,
    ...(key ? { 'idempotency-key': key } : {}),
  });

  const cleanupTenant = async (tenant: string): Promise<void> => {
    await db.execute(sql`ALTER TABLE cash_ledger_entries DISABLE TRIGGER trg_cash_ledger_append_only`);
    await db.execute(sql`DELETE FROM cash_refunds WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM washer_payouts WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM cash_ledger_entries WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM cash_idempotency_records WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM cash_expenses WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM cash_sessions WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM wash_tickets WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM washers WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM stations WHERE tenant_id = ${tenant}`);
    await db.execute(sql`DELETE FROM tenants WHERE id = ${tenant}`);
    await db.execute(sql`ALTER TABLE cash_ledger_entries ENABLE TRIGGER trg_cash_ledger_append_only`);
  };

  beforeAll(async () => {
    process.env.DATABASE_URL = testUrl!;
    database = createDatabase(config);
    db = database.db;
    service = new CashService(db);
    const route = await seed();
    routeTenant = route.tenant;
    routeStation = route.station;
    routePackage = route.packageId;
    routeWasher = route.washerId;
    routeTicket = route.ticketId;
    app = await buildApp({
      config,
      database: { health: { ping: async () => undefined }, db },
      tokenVerifier,
      memberships: resolver([routeStation], allCashPermissions),
      neonAuthClient,
      logger: false,
    });
  });

  afterAll(async () => {
    for (const tenant of seededTenants) await cleanupTenant(tenant);
    for (const packageId of seededPackages) {
      try { await db.execute(sql`DELETE FROM service_packages WHERE id = ${packageId}`); } catch { /* shared package */ }
    }
    await app.close();
    await database.pool.end();
  });

  it('opens, replays idempotency, pays with change, refunds, expenses, pays a washer and closes', async () => {
    const opened = await app.inject({
      method: 'POST',
      url: '/api/v1/app/cash/open',
      headers: headers(routeTenant, routeStation, 'it-open'),
      payload: { openingFloatFCFA: 50000 },
    });
    expect(opened.statusCode).toBe(200);
    const replay = await app.inject({
      method: 'POST',
      url: '/api/v1/app/cash/open',
      headers: headers(routeTenant, routeStation, 'it-open'),
      payload: { openingFloatFCFA: 50000 },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json().sessionId).toBe(opened.json().sessionId);

    const payment = await app.inject({
      method: 'POST',
      url: '/api/v1/app/cash/payments',
      headers: headers(routeTenant, routeStation, 'it-pay'),
      payload: { ticketId: routeTicket, cashReceivedFCFA: 7000 },
    });
    expect(payment.statusCode).toBe(200);
    expect(payment.json()).toMatchObject({ totalFCFA: 5000, cashReceivedFCFA: 7000, changeReturnedFCFA: 2000, commissionFCFA: 1500 });

    const refund = await app.inject({
      method: 'POST',
      url: '/api/v1/app/cash/refunds',
      headers: headers(routeTenant, routeStation, 'it-refund'),
      payload: { parentEntryId: payment.json().ledgerEntryId, amountFCFA: 2000, reason: 'test' },
    });
    expect(refund.statusCode).toBe(200);

    const expense = await app.inject({
      method: 'POST',
      url: '/api/v1/app/cash/expenses',
      headers: headers(routeTenant, routeStation, 'it-expense'),
      payload: { category: 'PRODUITS', description: 'test', amountFCFA: 1000 },
    });
    expect(expense.statusCode).toBe(200);

    const payout = await app.inject({
      method: 'POST',
      url: '/api/v1/app/cash/washer-payouts',
      headers: headers(routeTenant, routeStation, 'it-payout'),
      payload: { payouts: [{ washerId: routeWasher, commissionSettledFCFA: 150, tipFromDrawerFCFA: 500 }] },
    });
    expect(payout.statusCode).toBe(200);
    expect(payout.json().totalPayoutsFCFA).toBe(650);

    const close = await app.inject({
      method: 'POST',
      url: '/api/v1/app/cash/close',
      headers: headers(routeTenant, routeStation, 'it-close'),
      payload: { countedCashFCFA: 51350 },
    });
    expect(close.statusCode).toBe(200);
    expect(close.json()).toMatchObject({ expectedCashFCFA: 51350, declaredCashFCFA: 51350, varianceFCFA: 0 });

    const history = await app.inject({
      method: 'GET',
      url: '/api/v1/app/cash/closures-history?stationId=' + routeStation + '&dateFrom=2020-01-01&dateTo=2030-01-01',
      headers: headers(routeTenant, routeStation),
    });
    expect(history.statusCode).toBe(200);
    expect(history.json().totals).toMatchObject({ expectedCashFCFA: 51350, countedCashFCFA: 51350, varianceFCFA: 0 });
    expect(history.json().items).toHaveLength(1);
    expect(history.json().items[0].entries).toHaveLength(5);
    expect(history.json().items[0].paidTicketsCount).toBe(1);

    const secondClose = await app.inject({
      method: 'POST',
      url: '/api/v1/app/cash/close',
      headers: headers(routeTenant, routeStation, 'it-close-2'),
      payload: { countedCashFCFA: 52000 },
    });
    expect(secondClose.statusCode).toBe(409);
    expect(secondClose.json().code).toBe('CASH_SESSION_CLOSED');
  });

  it('rejects a refund above the paid amount and accepts a bounded refund', async () => {
    const ids = await seed();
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
    const ids = await seed();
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
      dateFrom: '2020-01-01', dateTo: '2030-01-01', onlyVariance: true,
    });
    expect(history.items).toHaveLength(1);
    expect(history.items[0].varianceFCFA).toBe(1000);
  });

  it('rejects an idempotency key reused with a different payload', async () => {
    const ids = await seed();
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
    const ids = await seed();
    const crossApp = await buildApp({
      config,
      database: { health: { ping: async () => undefined }, db },
      tokenVerifier,
      memberships: resolver([ids.station], allCashPermissions),
      neonAuthClient,
      logger: false,
    });
    try {
      const response = await crossApp.inject({
        method: 'POST',
        url: '/api/v1/app/cash/payments',
        headers: headers(ids.tenant, ids.otherStation!, 'cross'),
        payload: { ticketId: ids.otherTicket!, cashReceivedFCFA: 5000 },
      });
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe('STATION_MISMATCH');
    } finally {
      await crossApp.close();
    }
  });
});