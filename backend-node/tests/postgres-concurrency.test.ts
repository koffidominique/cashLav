import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Database } from '../src/config/database.js';
import { OnboardingProvisioner } from '../src/modules/auth/onboarding-provisioner.js';
import { TicketsService } from '../src/modules/tickets/tickets-service-tx.js';
import { CashService } from '../src/modules/cash/cash-service.js';
import { buildApp } from '../src/app.js';
import { allCashPermissions, authHeaders, makeConfig, makeResolver, stubNeonAuthClient, stubTokenVerifier } from './cash-integration-helpers.js';
import { localTestUrl, ticketFixture } from './postgres-test-helpers.js';

const enabled = process.env.RUN_POSTGRES_CONCURRENCY === '1';
describe.skipIf(!enabled)('transactions et concurrence PostgreSQL réseau', () => {
  let pool: pg.Pool;
  let db: Database;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: localTestUrl(), max: 12, statement_timeout: 15000 });
    db = drizzle(pool) as unknown as Database;
    await db.execute(sql`UPDATE subscription_plans SET updated_at = NOW(), entitlements = '{"maxStations":1,"maxUsers":5,"allowCrossStationAnalytics":false,"allowInventoryModule":false,"allowLoyaltyCRM":false,"allowCompensatingRefunds":false}'::jsonb WHERE code = 'STARTER'`);
    await db.execute(sql`INSERT INTO onboarding_policy (plan_code, subscription_status, duration_days)
      VALUES ('STARTER', 'TRIAL', 30) ON CONFLICT (singleton) DO UPDATE SET plan_code = 'STARTER', subscription_status = 'TRIAL', duration_days = 30`);
  });
  afterAll(async () => { await pool?.end(); });

  it('sérialise deux inscriptions du même utilisateur', async () => {
    const subject = randomUUID();
    const identity = { subject, email: 'owner@example.test', expiresAt: 2_000_000_000 };
    const input = { companyName: `company-${subject}`, stationName: 'Station', commune: 'Cocody', stationAddress: '', stationPhone: '', fullName: '', pinCode: '', accessToken: '', refreshToken: '' };
    const provisioner = new OnboardingProvisioner(db);
    await Promise.all([provisioner.create(identity, input), provisioner.create(identity, input)]);
    const result = await db.execute(sql`SELECT (SELECT count(*)::int FROM tenants WHERE name = ${input.companyName}) AS tenants,
      (SELECT count(*)::int FROM erp_memberships WHERE user_id = ${subject}) AS memberships,
      (SELECT count(*)::int FROM stations s JOIN tenants t ON t.id = s.tenant_id WHERE t.name = ${input.companyName}) AS stations`);
    expect(result.rows[0]).toMatchObject({ tenants: 1, memberships: 1, stations: 1 });
  });

  it('annule le tenant et les droits si la création de station échoue', async () => {
    const subject = randomUUID(), company = `rollback-${subject}`;
    await db.execute(sql.raw(`CREATE FUNCTION fail_test_station() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.name = 'ROLLBACK_TEST' THEN RAISE EXCEPTION 'test failure'; END IF; RETURN NEW; END $$`));
    await db.execute(sql.raw('CREATE TRIGGER fail_test_station BEFORE INSERT ON stations FOR EACH ROW EXECUTE FUNCTION fail_test_station()'));
    try {
      await expect(new OnboardingProvisioner(db).create({ subject, email: 'owner@example.test', expiresAt: 2_000_000_000 },
        { companyName: company, stationName: 'ROLLBACK_TEST', commune: 'Cocody', stationAddress: '', stationPhone: '', fullName: '', pinCode: '', accessToken: '', refreshToken: '' })).rejects.toThrow();
      const rows = await db.execute(sql`SELECT (SELECT count(*)::int FROM tenants WHERE name = ${company}) AS tenants,
        (SELECT count(*)::int FROM erp_memberships WHERE user_id = ${subject}) AS memberships`);
      expect(rows.rows[0]).toMatchObject({ tenants: 0, memberships: 0 });
    } finally {
      await db.execute(sql.raw('DROP TRIGGER fail_test_station ON stations'));
      await db.execute(sql.raw('DROP FUNCTION fail_test_station()'));
    }
  });

  it('rejoue une clé concurrente sans créer deux tickets', async () => {
    const f = await ticketFixture(db);
    const command = { tenantId: f.tenant, stationId: f.station, vehicleCategory: 'BERLINE', servicePackageId: f.pkg };
    const service = new TicketsService(db), key = `ticket-${randomUUID()}`;
    const [a, b] = await Promise.all([service.createTicket(command, key), service.createTicket(command, key)]);
    expect(a.ok && b.ok && a.ticket.id === b.ticket.id).toBe(true);
    const rows = await db.execute(sql`SELECT count(*)::int AS total FROM wash_tickets WHERE tenant_id = ${f.tenant}`);
    expect(rows.rows[0]?.total).toBe(1);
  });

  it('rejoue deux créations de commande HTTP concurrentes et persiste le modèle', async () => {
    const f = await ticketFixture(db);
    const app = await buildApp({ config: makeConfig(localTestUrl()), database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier, memberships: makeResolver(f.tenant, [f.station], ['tickets.create']),
      neonAuthClient: stubNeonAuthClient, ticketsWritesEnabled: true, logger: false });
    try {
      const headers = authHeaders(f.tenant, f.station, randomUUID());
      const payload = { licensePlate: 'AB-123', vehicleModel: 'Modèle', category: 'BERLINE', clientName: 'Client', clientPhone: '', packageId: f.pkg, extraOptionIds: [] };
      const send = () => app.inject({ method: 'POST', url: '/api/v1/app/orders', headers, payload });
      const [a, b] = await Promise.all([send(), send()]);
      expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
      expect(a.json().ticketId).toBe(b.json().ticketId);
      expect(a.json().workspaceRefreshRequired).toBe(true);
      const rows = await db.execute(sql`SELECT vehicle_model FROM wash_tickets WHERE tenant_id = ${f.tenant}`);
      expect(rows.rows).toEqual([{ vehicle_model: 'Modèle' }]);
    } finally { await app.close(); }
  });

  it('réserve une seule fois une baie demandée simultanément', async () => {
    const f = await ticketFixture(db);
    const command = { tenantId: f.tenant, stationId: f.station, vehicleCategory: 'BERLINE', servicePackageId: f.pkg, washBayId: f.bayA };
    const service = new TicketsService(db);
    const results = await Promise.all([service.createTicket(command, randomUUID()), service.createTicket(command, randomUUID())]);
    expect(results.filter(r => r.ok)).toHaveLength(1);
    expect(results.filter(r => !r.ok && r.failure.kind === 'conflict')).toHaveLength(1);
    const state = await db.execute(sql`SELECT status, current_ticket_id FROM wash_bays WHERE id = ${f.bayA}`);
    expect(state.rows[0]).toMatchObject({ status: 'OCCUPEE', current_ticket_id: expect.any(String) });
  });

  it('empêche deux baies de consommer le même stock insuffisant', async () => {
    const f = await ticketFixture(db, 80);
    const command = { tenantId: f.tenant, stationId: f.station, vehicleCategory: 'BERLINE', servicePackageId: f.pkg };
    const service = new TicketsService(db);
    const results = await Promise.all([service.createTicket({ ...command, washBayId: f.bayA }, randomUUID()),
      service.createTicket({ ...command, washBayId: f.bayB }, randomUUID())]);
    expect(results.filter(r => r.ok)).toHaveLength(1);
    const stock = await db.execute(sql`SELECT quantity FROM inventory_items WHERE id = ${f.item}`);
    const logs = await db.execute(sql`SELECT count(*)::int AS total FROM inventory_consumptions WHERE inventory_item_id = ${f.item}`);
    expect(Number(stock.rows[0]?.quantity)).toBe(0.02);
    expect(logs.rows[0]?.total).toBe(1);
  });

  it('retourne un conflit métier pour deux ouvertures concurrentes de la même caisse', async () => {
    const f = await ticketFixture(db);
    const app = await buildApp({ config: makeConfig(localTestUrl()), database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier, memberships: makeResolver(f.tenant, [f.station], allCashPermissions), neonAuthClient: stubNeonAuthClient, logger: false });
    try {
      const open = (key: string) => app.inject({ method: 'POST', url: '/api/v1/app/cash/open',
        headers: authHeaders(f.tenant, f.station, key), payload: { openingFloatFCFA: 1000 } });
      const responses = await Promise.all([open(randomUUID()), open(randomUUID())]);
      expect(responses.map(r => r.statusCode).sort()).toEqual([200, 409]);
      expect(responses.find(r => r.statusCode === 409)?.json().code).toBe('CASH_SESSION_ALREADY_OPEN');
    } finally { await app.close(); }
  });

  it('rejoue une ouverture et refuse deux paiements simultanés du même ticket', async () => {
    const f = await ticketFixture(db), tickets = new TicketsService(db), cash = new CashService(db);
    const ticket = await tickets.createTicket({ tenantId: f.tenant, stationId: f.station, vehicleCategory: 'BERLINE', servicePackageId: f.pkg }, randomUUID());
    if (!ticket.ok) throw new Error('fixture ticket creation failed');
    const open = { tenantId: f.tenant, stationId: f.station, openingFloatFCFA: 1000, operatorName: 'test', idempotencyKey: randomUUID() };
    const [a, b] = await Promise.all([cash.open(open), cash.open(open)]);
    expect(a.sessionId).toBe(b.sessionId);
    await db.execute(sql`UPDATE wash_tickets SET status = 'PRET_A_ENCAISSER' WHERE id = ${ticket.ticket.id}`);
    const payment = { tenantId: f.tenant, stationId: f.station, ticketId: ticket.ticket.id, cashReceivedFCFA: 5000, operatorName: 'test' };
    const results = await Promise.allSettled([cash.payment({ ...payment, idempotencyKey: randomUUID() }), cash.payment({ ...payment, idempotencyKey: randomUUID() })]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter(r => r.status === 'rejected')).toHaveLength(1);
    const ledger = await db.execute(sql`SELECT count(*)::int AS total FROM cash_ledger_entries WHERE ticket_id = ${ticket.ticket.id} AND entry_type = 'PAYMENT_IN'`);
    expect(ledger.rows[0]?.total).toBe(1);
  });
});
