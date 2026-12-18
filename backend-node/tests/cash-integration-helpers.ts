import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '../src/config/database.js';
import type { AppConfig } from '../src/config/env.js';
import { AuthenticationError } from '../src/modules/auth/token-verifier.js';
import type { ActiveMembership, MembershipResolver } from '../src/modules/auth/membership-repository.js';
import type { NeonAuthClient } from '../src/modules/auth/neon-auth-client.js';

export const allCashPermissions = [
  'cash.open', 'cash.collect', 'cash.refund', 'cash.expense.create',
  'cash.close', 'cash.view', 'cash.payout',
];

export const makeConfig = (testUrl: string): AppConfig => ({
  NODE_ENV: 'test',
  LOG_LEVEL: 'silent',
  FRONTEND_URL: 'http://localhost:5173',
  DATABASE_URL: testUrl,
} as unknown as AppConfig);

export const stubTokenVerifier = {
  verify: async (token: string) => {
    if (token !== 'test-token') throw new AuthenticationError();
    return { subject: 'cash-user', email: 'cash@example.invalid', expiresAt: 2_000_000_000 };
  },
};

export const stubNeonAuthClient = {
  health: async () => ({ configured: true, emailActionsReady: true, signupReady: true }),
  login: async () => { throw new Error('unused'); },
  signup: async () => { throw new Error('unused'); },
  refresh: async () => { throw new Error('unused'); },
  recover: async () => ({ message: '' }),
  resetPassword: async () => undefined,
  logout: async () => undefined,
} as unknown as NeonAuthClient;

export const makeResolver = (tenantId: string, stationIds: string[], permissions: string[]): MembershipResolver => ({
  listActiveMemberships: async (): Promise<ActiveMembership[]> => [{
    tenantId,
    stationIds,
    role: 'CASHIER',
    permissions: permissions as ActiveMembership['permissions'],
  }],
});

export const authHeaders = (tenant: string, station: string, key?: string) => ({
  authorization: 'Bearer test-token',
  'x-tenant-id': tenant,
  'x-station-id': station,
  ...(key ? { 'idempotency-key': key } : {}),
});

export async function seedCashIntegrationTenant(
  db: Database,
  seededTenants: string[],
  seededPackages: string[],
) {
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
}

export async function cleanupCashIntegrationTenant(db: Database, tenant: string): Promise<void> {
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
}
