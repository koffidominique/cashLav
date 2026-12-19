import { checkSimpleOrder } from './order-create-check.js';
import { readFile } from 'node:fs/promises';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { sql } from 'drizzle-orm';
import { isWorkspaceSnapshot } from '../../src/lib/api/core.ts';
import { buildApp } from '../src/app.js';
import { bindPositionalParameters, type Database } from '../src/config/database.js';
import { PostgresMembershipRepository } from '../src/modules/auth/membership-repository.js';
import { AuthenticationError } from '../src/modules/auth/token-verifier.js';
import { makeConfig, stubNeonAuthClient } from './cash-integration-helpers.js';
import { createTokenRevocation } from '../src/modules/auth/token-revocation.js';

const subject = '96b62438-d13f-4b1e-a10b-968dc74f830e';
const verifier = { verify: async (token: string) => {
  if (!['valid', 'new-user'].includes(token)) throw new AuthenticationError();
  return { subject: token === 'new-user' ? '25adf46c-7605-4f23-b13c-a4ebdfdc8e22' : subject, email: 'owner@example.test', expiresAt: 2_000_000_000 };
} };

describe('onboarding PostgreSQL embarqué', () => {
  const pg = new PGlite();
  let app: Awaited<ReturnType<typeof buildApp>>;
  let db: ReturnType<typeof drizzle>;
  const payload = { companyName: 'Lavage', stationName: 'Station A', commune: 'Cocody',
    accessToken: 'valid', refreshToken: 'refresh' };

  beforeAll(async () => {
    await pg.exec('CREATE SCHEMA auth; CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;');
    const initial = await readFile(new URL('../../migrations/001_init_schema.sql', import.meta.url), 'utf8');
    await pg.exec(initial.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', ''));
    for (const name of ['002_node_tickets_numbering_idempotency.sql', '003_cash_ledger.sql', '004_erp_memberships.sql', '005_service_package_tenant.sql', '006_inventory_consumption.sql', '007_workspace_contract.sql', '008_onboarding_policy.sql', '010_auth_token_revocations.sql']) {
      await pg.exec(await readFile(new URL(`../../migrations/${name}`, import.meta.url), 'utf8'));
    }
    await pg.exec(`UPDATE subscription_plans SET updated_at = NOW(), entitlements = '{"maxStations":1,"maxUsers":5,"allowCrossStationAnalytics":false,"allowInventoryModule":true,"allowLoyaltyCRM":false,"allowCompensatingRefunds":false}'::jsonb WHERE code = 'STARTER';
      INSERT INTO onboarding_policy (plan_code, subscription_status, duration_days) VALUES ('STARTER', 'TRIAL', 30);`);
    db = drizzle(pg);
    const memberships = new PostgresMembershipRepository({ query: async (statement, values = []) => {
      const result = await db.execute(bindPositionalParameters(statement, values));
      return { rows: result.rows as Record<string, unknown>[] };
    } });
    app = await buildApp({ config: makeConfig('postgresql://example.invalid/test'),
      database: { health: { ping: async () => undefined }, db: db as unknown as Database },
      memberships, tokenVerifier: verifier, neonAuthClient: stubNeonAuthClient, ticketsWritesEnabled: true, logger: false,
      tokenRevocation: createTokenRevocation(db as unknown as Database), });
  }, 30000);
  afterAll(async () => { await app?.close(); await pg.close(); });

  it('crée le tenant, la station et les droits puis rejoue sans doublon', async () => {
    const first = await app.inject({ method: 'POST', url: '/api/v1/auth/onboarding', payload });
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().session).toMatchObject({ actorRole: 'OWNER', accessToken: 'valid' });
    const again = await app.inject({ method: 'POST', url: '/api/v1/auth/onboarding', payload });
    expect(again.statusCode, again.body).toBe(200);
    expect(again.json().session.tenantId).toBe(first.json().session.tenantId);
    const counts = await db.execute(sql`SELECT (SELECT count(*) FROM tenants) AS tenants,
      (SELECT count(*) FROM stations) AS stations, (SELECT count(*) FROM erp_memberships) AS memberships`);
    expect(counts.rows[0]).toMatchObject({ tenants: 1, stations: 1, memberships: 1 });
    const snapshot = await app.inject({ method: 'GET', url: `/api/v1/stations/${first.json().session.stationId}/snapshot`,
      headers: { authorization: 'Bearer valid', 'x-tenant-id': first.json().session.tenantId,
        'x-station-id': first.json().session.stationId } });
    expect(snapshot.statusCode, snapshot.body).toBe(200);
  });

  it('crée une commande complète avec rejeu, options, fidélité et annulation refusée hors périmètre', async () => {
    await checkSimpleOrder(app, db, subject);
  });

  it('lit un workspace persistant après configuration explicite', async () => {
    const membership = await db.execute(sql`SELECT tenant_id, station_id FROM erp_memberships WHERE user_id = ${subject}`);
    const tenant = String(membership.rows[0]?.tenant_id), station = String(membership.rows[0]?.station_id);
    const headers = { authorization: 'Bearer valid', 'x-tenant-id': tenant, 'x-station-id': station };
    const response = await app.inject({ method: 'GET', url: '/api/v1/app/workspace', headers });
    expect(response.statusCode, response.body).toBe(200);
    const workspace = response.json().workspace;
    expect(isWorkspaceSnapshot(workspace)).toBe(true);
    expect(workspace.tenant).toMatchObject({ id: tenant, name: 'Lavage', ownerEmail: 'owner@example.test' });
    expect(workspace.plan.entitlements.maxUsers).toBe(5);
    expect(workspace.stations).toMatchObject([{ id: station, code: station, commune: 'Cocody' }]);
    expect(workspace.activeStationId).toBe(station);
    for (const field of ['bays', 'packages', 'options', 'washers', 'tickets', 'cashSessions', 'cashLedger', 'inventory', 'customers', 'smsLogs', 'weeklyShifts', 'leaveRequests']) {
      expect(Array.isArray(workspace[field])).toBe(true);
    }
    const cash = await app.inject({ method: 'POST', url: '/api/v1/app/cash/open', headers: { ...headers, 'idempotency-key': 'open-ws' }, payload: { openingFloatFCFA: 1000 } });
    expect(cash.statusCode, cash.body).toBe(200);
    expect(isWorkspaceSnapshot(cash.json().workspace)).toBe(true);
    expect(cash.json().workspace.cashSessions[0].openingFloatFCFA).toBe(1000);
    const denied = await app.inject({ method: 'GET', url: '/api/v1/app/workspace?stationId=other', headers });
    expect(denied.statusCode).toBe(403);
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/app/workspace', headers: { 'x-tenant-id': tenant, 'x-station-id': station } });
    expect(anonymous.statusCode).toBe(401);
  });

  it('crée un ticket de façon idempotente sans perdre le téléphone', async () => {
    const row = await db.execute(sql`SELECT tenant_id, station_id FROM erp_memberships WHERE user_id = ${subject}`);
    const tenant = String(row.rows[0]?.tenant_id);
    const station = String(row.rows[0]?.station_id);
    const headers = { authorization: 'Bearer valid', 'x-tenant-id': tenant, 'x-station-id': station,
      'idempotency-key': 'embedded-ticket-1' };
    const body = { stationId: station, vehicleCategory: 'BERLINE', servicePackageId: 'test-package', clientPhone: '0700000000' };
    const missing = await app.inject({ method: 'POST', url: '/api/v1/tickets', headers, payload: body });
    expect(missing.statusCode, missing.body).toBe(404);
    await db.execute(sql`INSERT INTO service_packages (id, tenant_id, name, prices_fcfa)
      VALUES ('test-package', ${tenant}, 'Test', '{"BERLINE":5000,"SUV_4X4":7000,"PICKUP":8000,"MOTO":2000,"MINICAR":9000}'::jsonb)`);
    const created = await app.inject({ method: 'POST', url: '/api/v1/tickets', headers, payload: body });
    expect(created.statusCode, created.body).toBe(201);
    expect(created.json().client_phone).toBe('0700000000');
    const replay = await app.inject({ method: 'POST', url: '/api/v1/tickets', headers, payload: body });
    expect(replay.statusCode, replay.body).toBe(201);
    expect(replay.json().id).toBe(created.json().id);
    const mismatch = await app.inject({ method: 'POST', url: '/api/v1/tickets', headers,
      payload: { ...body, clientPhone: '0100000000' } });
    expect(mismatch.statusCode).toBe(409);
    await db.execute(sql`UPDATE service_packages SET shampoo_ml = 90 WHERE id = 'test-package'`);
    const createdBay = await db.execute(sql`INSERT INTO wash_bays (tenant_id, station_id, name)
      VALUES (${tenant}, ${station}, 'Baie A') RETURNING id`);
    const bayId = String(createdBay.rows[0]?.id);
    const noStock = await app.inject({ method: 'POST', url: '/api/v1/tickets',
      headers: { ...headers, 'idempotency-key': 'bay-create' }, payload: { ...body, washBayId: bayId } });
    expect(noStock.statusCode).toBe(409);
    await db.execute(sql`INSERT INTO inventory_items (id, tenant_id, station_id, name, unit, quantity, unit_cost_fcfa)
      VALUES ('shampoo', ${tenant}, ${station}, 'Shampoo', 'L', 1, 2000)`);
    await db.execute(sql`UPDATE inventory_items SET sku = 'SHAMP' WHERE id = 'shampoo'`);
    await db.execute(sql`INSERT INTO station_consumables (tenant_id, station_id, kind, inventory_item_id)
      VALUES (${tenant}, ${station}, 'SHAMPOO', 'shampoo')`);
    await db.execute(sql`UPDATE inventory_items SET quantity = 0.050 WHERE id = 'shampoo'`);
    const insufficient = await app.inject({ method: 'POST', url: '/api/v1/tickets',
      headers: { ...headers, 'idempotency-key': 'bay-create' }, payload: { ...body, washBayId: bayId } });
    expect(insufficient.statusCode).toBe(409);
    expect(insufficient.json().code).toBe('INVENTORY_UNAVAILABLE');
    await db.execute(sql`UPDATE inventory_items SET quantity = 1 WHERE id = 'shampoo'`);
    const bay = await app.inject({ method: 'POST', url: '/api/v1/tickets',
      headers: { ...headers, 'idempotency-key': 'bay-create' }, payload: { ...body, washBayId: bayId } });
    expect(bay.statusCode, bay.body).toBe(201);
    expect(bay.json()).toMatchObject({ bay_id: bayId, status: 'EN_LAVAGE' });
    const storedBay = await db.execute(sql`SELECT status, current_ticket_id FROM wash_bays WHERE id = ${bayId}`);
    expect(storedBay.rows[0]).toMatchObject({ status: 'OCCUPEE', current_ticket_id: bay.json().id });
    const repeated = await app.inject({ method: 'POST', url: '/api/v1/tickets',
      headers: { ...headers, 'idempotency-key': 'bay-create' }, payload: { ...body, washBayId: bayId } });
    expect(repeated.statusCode).toBe(201);
    expect(repeated.json().id).toBe(bay.json().id);
    const consumption = await db.execute(sql`SELECT quantity_milli_deducted, cost_fcfa FROM inventory_consumptions WHERE ticket_id = ${bay.json().id}`);
    expect(consumption.rows).toMatchObject([{ quantity_milli_deducted: 90, cost_fcfa: 180 }]);
    const stock = await db.execute(sql`SELECT quantity FROM inventory_items WHERE id = 'shampoo'`);
    expect(Number(stock.rows[0]?.quantity)).toBe(0.91);
    const workspaceResponse = await app.inject({ method: 'GET', url: '/api/v1/app/workspace', headers });
    expect(workspaceResponse.statusCode, workspaceResponse.body).toBe(200);
    const workspace = workspaceResponse.json().workspace;
    expect(workspace.tickets).toEqual(expect.arrayContaining([expect.objectContaining({ id: bay.json().id, clientPhone: body.clientPhone, bayId })]));
    expect(workspace.inventory).toEqual([expect.objectContaining({ sku: 'SHAMP', quantityMilli: 910 })]);
    expect(workspace.packages).toEqual(expect.arrayContaining([expect.objectContaining({ id: 'test-package', pricesFCFA: expect.objectContaining({ BERLINE: 5000 }) })]));
    const unavailable = await app.inject({ method: 'POST', url: '/api/v1/tickets',
      headers: { ...headers, 'idempotency-key': 'bay-other' }, payload: { ...body, washBayId: bayId } });
    expect(unavailable.statusCode).toBe(409);
    const otherStation = await db.execute(sql`INSERT INTO stations (tenant_id, name) VALUES (${tenant}, 'B') RETURNING id`);
    const otherBay = await db.execute(sql`INSERT INTO wash_bays (tenant_id, station_id, name)
      VALUES (${tenant}, ${otherStation.rows[0]?.id}, 'Baie B') RETURNING id`);
    const outOfScope = await app.inject({ method: 'POST', url: '/api/v1/tickets',
      headers: { ...headers, 'idempotency-key': 'bay-other-station' },
      payload: { ...body, washBayId: otherBay.rows[0]?.id } });
    expect(outOfScope.statusCode).toBe(409);
    const restrictedWorkspace = await app.inject({ method: 'GET', url: '/api/v1/app/workspace', headers });
    expect(restrictedWorkspace.statusCode, restrictedWorkspace.body).toBe(200);
    expect(restrictedWorkspace.json().workspace.access.redacted).toContain('customers');
    expect(restrictedWorkspace.json().workspace.stations).toHaveLength(1);
    const foreign = await app.inject({ method: 'POST', url: '/api/v1/tickets',
      headers: { ...headers, 'idempotency-key': 'bay-foreign' },
      payload: { ...body, washBayId: '00000000-0000-4000-8000-000000000000' } });
    expect(foreign.statusCode).toBe(409);
  });

  it('ne donne pas toutes les stations à un manager avec station_id nul', async () => {
    const current = await db.execute(sql`SELECT id FROM tenants LIMIT 1`);
    const tenant = String(current.rows[0]?.id);
    const stationResult = await db.execute(sql`SELECT station_id AS id FROM erp_memberships WHERE user_id = ${subject}`);
    const station = String(stationResult.rows[0]?.id);
    const manager = 'fb7a4d70-081d-48e2-b0f9-0aa903332c91';
    await db.execute(sql`INSERT INTO stations (tenant_id, name) VALUES (${tenant}, 'Autre station')`);
    await db.execute(sql`INSERT INTO tenant_members (user_id, tenant_id, role, status) VALUES (${manager}, ${tenant}, 'MANAGER', 'ACTIVE')`);
    await db.execute(sql`INSERT INTO erp_memberships (user_id, tenant_id, station_id, station_ids, role)
      VALUES (${manager}, ${tenant}, NULL, ARRAY[${station}::uuid], 'MANAGER')`);
    const repo = new PostgresMembershipRepository({ query: async (statement, values = []) => ({
      rows: (await db.execute(bindPositionalParameters(statement, values))).rows as Record<string, unknown>[],
    }) });
    const memberships = await repo.listActiveMemberships(manager);
    expect(memberships[0]?.stationIds).toEqual([station]);
  });

  it('refuse une inscription sans politique configurée sans créer de données', async () => {
    await db.execute(sql`DELETE FROM onboarding_policy`);
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/onboarding',
      payload: { ...payload, accessToken: 'new-user' } });
    expect(response.statusCode).toBe(503);
    expect(response.json().code).toBe('ONBOARDING_POLICY_NOT_CONFIGURED');
    expect((await db.execute(sql`SELECT count(*) AS total FROM tenants`)).rows[0]?.total).toBe(1);
    await db.execute(sql`INSERT INTO onboarding_policy (plan_code, subscription_status, duration_days) VALUES ('STARTER', 'TRIAL', 30)`);
  });

  it('refuse un PIN non pris en charge sans créer de données', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/onboarding',
      payload: { ...payload, accessToken: 'new-user', pinCode: '1234' } });
    expect(response.statusCode, response.body).toBe(400);
    const counts = await db.execute(sql`SELECT count(*) AS total FROM tenants`);
    expect(counts.rows[0]?.total).toBe(1);
  });

  it('refuse un jeton invalide', async () => {
    const response = await app.inject({ method: 'POST', url: '/api/v1/auth/onboarding', payload: { ...payload, accessToken: 'invalid' } });
    expect(response.statusCode).toBe(401);
  });

  it('révoque le jeton d’accès à la déconnexion', async () => {
    const onboarded = await app.inject({ method: 'POST', url: '/api/v1/auth/onboarding',
      payload: { ...payload, accessToken: 'new-user', refreshToken: 'refresh-new' } });
    expect(onboarded.statusCode, onboarded.body).toBe(200);
    const tenant = onboarded.json().session.tenantId;
    const station = onboarded.json().session.stationId;
    const headers = { authorization: 'Bearer new-user', 'x-tenant-id': tenant, 'x-station-id': station };
    const before = await app.inject({ method: 'GET', url: '/api/v1/app/workspace', headers });
    expect(before.statusCode, before.body).toBe(200);
    const logout = await app.inject({ method: 'POST', url: '/api/v1/auth/logout', headers });
    expect(logout.statusCode, logout.body).toBe(200);
    const after = await app.inject({ method: 'GET', url: '/api/v1/app/workspace', headers });
    expect(after.statusCode, after.body).toBe(401);
  });
});
