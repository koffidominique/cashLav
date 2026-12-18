import { randomUUID } from 'node:crypto';
import './src/config/load-env.js';
import { createDatabase } from './src/config/database.js';
import { parseEnv } from './src/config/env.js';
import { CashService } from './src/modules/cash/cash-service.js';
import { sql } from 'drizzle-orm';

const config = parseEnv();
const database = createDatabase(config);
const db = database.db;
const service = new CashService(db);
const tenantId = randomUUID();
const stationId = randomUUID();
const packageId = `test-pkg-${Date.now()}`;
const key = `min-${Date.now()}`;

try {
  await db.execute(sql`INSERT INTO tenants (id, name, status) VALUES (${tenantId}, 'Cash Min Test', 'ACTIVE')`);
  await db.execute(sql`INSERT INTO stations (id, tenant_id, name, is_active) VALUES (${stationId}, ${tenantId}, 'Cash Min Station', true)`);
  await db.execute(sql`INSERT INTO service_packages (id, name, commission_rate, prices_fcfa) VALUES (${packageId}, 'Test', 30, '{"BERLINE": 5000}'::jsonb)`);
  await service.open({ tenantId, stationId, openingFloatFCFA: 50000, operatorName: 't', idempotencyKey: `${key}-open` });
  const first = await service.close({ tenantId, stationId, countedCashFCFA: 51000, operatorName: 't', idempotencyKey: `${key}-close1` });
  console.log('first', first);
  try {
    const second = await service.close({ tenantId, stationId, countedCashFCFA: 52000, operatorName: 't', idempotencyKey: `${key}-close2` });
    console.log('SECOND SUCCEEDED (BUG)', second);
  } catch (error) {
    console.log('second rejected as expected:', error instanceof Error ? error.message : String(error));
  }
  const row = await db.execute(sql`SELECT id, status, closed_at, counted_cash_fcfa, variance_fcfa FROM cash_sessions WHERE tenant_id = ${tenantId}`);
  console.log('session', row.rows);
} finally {
  try {
    await db.execute(sql`ALTER TABLE cash_ledger_entries DISABLE TRIGGER trg_cash_ledger_append_only`);
    await db.execute(sql`DELETE FROM cash_refunds WHERE tenant_id = ${tenantId}`);
    await db.execute(sql`DELETE FROM washer_payouts WHERE tenant_id = ${tenantId}`);
    await db.execute(sql`DELETE FROM cash_ledger_entries WHERE tenant_id = ${tenantId}`);
    await db.execute(sql`DELETE FROM cash_idempotency_records WHERE tenant_id = ${tenantId}`);
    await db.execute(sql`DELETE FROM cash_expenses WHERE tenant_id = ${tenantId}`);
    await db.execute(sql`DELETE FROM cash_sessions WHERE tenant_id = ${tenantId}`);
    await db.execute(sql`DELETE FROM service_packages WHERE id = ${packageId}`);
    await db.execute(sql`DELETE FROM stations WHERE id = ${stationId}`);
    await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
    await db.execute(sql`ALTER TABLE cash_ledger_entries ENABLE TRIGGER trg_cash_ledger_append_only`);
  } catch (error) {
    console.error('cleanup failed', error);
  }
  await database.pool.end();
}