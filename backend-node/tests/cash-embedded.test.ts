import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { buildApp } from '../src/app.js';
import type { Database } from '../src/config/database.js';
import { allCashPermissions, authHeaders, makeConfig, makeResolver, seedCashIntegrationTenant,
  stubNeonAuthClient, stubTokenVerifier } from './cash-integration-helpers.js';

// Embedded PostgreSQL exercises SQL/transactions without external credentials. It does
// not replace integration against the actual Neon/PostgreSQL deployment and migrations.
describe('caisse sur PostgreSQL embarqué', () => {
  const pg = new PGlite();
  let app: Awaited<ReturnType<typeof buildApp>>;
  let tenant: string;
  let station: string;
  let ticket: string;
  let washer: string;

  beforeAll(async () => {
    await pg.exec('CREATE SCHEMA auth; CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;');
    const migration = await readFile(new URL('../../migrations/001_init_schema.sql', import.meta.url), 'utf8');
    await pg.exec(migration.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', ''));
    const db = drizzle(pg) as unknown as Database;
    const ids = await seedCashIntegrationTenant(db, [], []);
    ({ tenant, station, ticketId: ticket, washerId: washer } = ids);
    app = await buildApp({ config: makeConfig('postgresql://example.invalid/test'),
      database: { health: { ping: async () => undefined }, db }, tokenVerifier: stubTokenVerifier,
      memberships: makeResolver(tenant, [station], allCashPermissions), neonAuthClient: stubNeonAuthClient, logger: false });
  }, 30000);

  afterAll(async () => { await app?.close(); await pg.close(); });

  it('ouvre, rejoue, encaisse, rembourse, paie et clôture avec un journal cohérent', async () => {
    const post = (path: string, key: string, payload: object) => app.inject({ method: 'POST',
      url: `/api/v1/app/cash/${path}`, headers: authHeaders(tenant, station, key), payload });
    const open = await post('open', 'embedded-open', { openingFloatFCFA: 50000 });
    expect(open.statusCode, open.body).toBe(200);
    const replay = await post('open', 'embedded-open', { openingFloatFCFA: 50000 });
    expect(replay.json().sessionId).toBe(open.json().sessionId);
    const payment = await post('payments', 'embedded-pay', { ticketId: ticket, cashReceivedFCFA: 7000 });
    expect(payment.statusCode, payment.body).toBe(200);
    expect(payment.json()).toMatchObject({ totalFCFA: 5000, changeReturnedFCFA: 2000 });
    const refund = await post('refunds', 'embedded-refund', { parentEntryId: payment.json().ledgerEntryId, amountFCFA: 2000, reason: 'Test' });
    expect(refund.statusCode, refund.body).toBe(200);
    const expense = await post('expenses', 'embedded-expense', { category: 'PRODUITS', description: 'Test', amountFCFA: 1000 });
    expect(expense.statusCode, expense.body).toBe(200);
    const payout = await post('washer-payouts', 'embedded-payout', { payouts: [{ washerId: washer, commissionSettledFCFA: 150, tipFromDrawerFCFA: 500 }] });
    expect(payout.statusCode, payout.body).toBe(200);
    const close = await post('close', 'embedded-close', { countedCashFCFA: 51350 });
    expect(close.statusCode, close.body).toBe(200);
    expect(close.json()).toMatchObject({ expectedCashFCFA: 51350, varianceFCFA: 0 });
    const history = await app.inject({ method: 'GET', url: `/api/v1/app/cash/closures-history?stationId=${station}`,
      headers: authHeaders(tenant, station) });
    expect(history.statusCode, history.body).toBe(200);
    expect(history.json().items[0].entries).toHaveLength(5);
    const nextSession = await post('open', 'embedded-open-next', { openingFloatFCFA: 10000 });
    expect(nextSession.statusCode, nextSession.body).toBe(200);
    expect(nextSession.json().sessionId).not.toBe(open.json().sessionId);
    const conflict = await post('open', 'embedded-open', { openingFloatFCFA: 20000 });
    expect(conflict.statusCode).toBe(409);
    expect(conflict.json().code).toBe('IDEMPOTENCY_CONFLICT');
  }, 30000);
});
