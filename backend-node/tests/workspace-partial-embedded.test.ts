import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { Database } from '../src/config/database.js';
import type { ActiveMembership } from '../src/modules/auth/membership-repository.js';
import { makeConfig, stubNeonAuthClient, stubTokenVerifier } from './cash-integration-helpers.js';
import { isWorkspaceSnapshot } from '../../src/lib/api/core.ts';

const tenant = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const station = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const other = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

describe('workspace partiel', () => {
  it('masque les domaines sans permission et ne révèle pas les données fidélité multi-stations', async () => {
    const pg = new PGlite();
    try {
      await pg.exec('CREATE SCHEMA auth; CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;');
      const initial = await readFile(new URL('../../migrations/001_init_schema.sql', import.meta.url), 'utf8');
      await pg.exec(initial.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', ''));
      for (const name of ['003_cash_ledger.sql', '005_service_package_tenant.sql', '006_inventory_consumption.sql', '007_workspace_contract.sql']) {
        await pg.exec(await readFile(new URL(`../../migrations/${name}`, import.meta.url), 'utf8'));
      }
      await pg.exec(`
        UPDATE subscription_plans SET updated_at = NOW(), entitlements = '{"maxStations":2,"maxUsers":5,"allowCrossStationAnalytics":false,"allowInventoryModule":true,"allowLoyaltyCRM":true,"allowCompensatingRefunds":false}'::jsonb WHERE code = 'STARTER';
        INSERT INTO tenants (id,name,slug,owner_email) VALUES ('${tenant}','Company','company','owner@example.test');
        INSERT INTO stations (id,tenant_id,name,code,commune) VALUES
          ('${station}','${tenant}','A','A','Cocody'), ('${other}','${tenant}','Secret','B','Abobo');
        INSERT INTO subscriptions (tenant_id,plan_code,current_period_start,current_period_end)
          VALUES ('${tenant}','STARTER',NOW(),NOW() + interval '30 days');
        INSERT INTO sms_gateway_configs (tenant_id,enabled,sender_id) VALUES ('${tenant}',false,'SECRET');
        INSERT INTO wash_tickets (tenant_id,station_id,ticket_number,category,client_name)
          VALUES ('${tenant}','${station}','A1','BERLINE','Allowed'), ('${tenant}','${other}','B1','BERLINE','Secret client');
        INSERT INTO customers_loyalty (tenant_id,license_plate,client_name,total_spent_fcfa)
          VALUES ('${tenant}','AA-123','Secret client',9000);
        INSERT INTO cash_sessions (tenant_id, station_id, opening_float_fcfa) VALUES ('${tenant}','${station}', 5000);
      `);
      const db = drizzle(pg) as unknown as Database;
      const membership: ActiveMembership = { tenantId: tenant, stationIds: [station], role: 'OWNER',
        permissions: ['workspace.view', 'tickets.view'] };
      const app = await buildApp({ config: makeConfig('postgresql://invalid/test'), logger: false,
        database: { health: { ping: async () => undefined }, db }, tokenVerifier: stubTokenVerifier,
        memberships: { listActiveMemberships: async () => [membership] }, neonAuthClient: stubNeonAuthClient });
      try {
        const headers = { authorization: 'Bearer test-token', 'x-tenant-id': tenant, 'x-station-id': station };
        const read = () => app.inject({ method: 'GET', url: '/api/v1/app/workspace', headers });
        const response = await read();
        expect(response.statusCode, response.body).toBe(200);
        const ws = response.json().workspace;
        expect(isWorkspaceSnapshot(ws)).toBe(true);
        expect(ws.stations.map((x: { id: string }) => x.id)).toEqual([station]);
        expect(ws.tickets.map((x: { clientName: string }) => x.clientName)).toEqual(['Allowed']);
        expect(ws.access.redacted).toEqual(expect.arrayContaining(['cash', 'customers', 'sms', 'catalog']));
        expect(ws.cashSessions).toEqual([]); expect(ws.smsConfig).toBeNull(); expect(ws.customers).toEqual([]);
        expect(response.body).not.toContain('Secret client');
        membership.permissions.push('cash.view', 'customers.view');
        const cashView = (await read()).json().workspace;
        expect(cashView.cashSessions[0].openingFloatFCFA).toBe(5000);
        expect(cashView.customers).toEqual([]); // aggregate covers inaccessible station B
        expect(cashView.access.redacted).toContain('customers');
        membership.stationIds.push(other);
        const full = (await read()).json().workspace;
        expect(full.customers[0].clientName).toBe('Secret client');
        expect(full.access.redacted).not.toContain('customers');
        membership.stationIds = [station];
        const denied = await app.inject({ method: 'GET', url: '/api/v1/app/workspace',
          headers: { ...headers, 'x-station-id': other } });
        expect(denied.statusCode).toBe(403);
      } finally { await app.close(); }
    } finally { await pg.close(); }
  }, 30000);
});
