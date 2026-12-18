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
const washerId = randomUUID();
const ticketId = randomUUID();
const key = `manual-${Date.now()}`;

try {
  await db.execute(sql`INSERT INTO tenants (id, name, status) VALUES (${tenantId}, 'Cash Manual Test', 'ACTIVE')`);
  await db.execute(sql`INSERT INTO stations (id, tenant_id, name, address, is_active) VALUES (${stationId}, ${tenantId}, 'Cash Manual Station', 'Abidjan', true)`);
  await db.execute(sql`INSERT INTO service_packages (id, name, commission_rate, prices_fcfa) VALUES (${packageId}, 'Test Package', 30, '{"BERLINE": 5000}'::jsonb)`);
  await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washerId}, ${tenantId}, ${stationId}, 'Test Washer')`);
  await db.execute(sql`INSERT INTO wash_tickets (id, tenant_id, station_id, ticket_number, category, package_id, package_name, base_price_fcfa, total_fcfa, status) VALUES (${ticketId}, ${tenantId}, ${stationId}, ${`TK-MANUAL-${Date.now()}`}, 'BERLINE', ${packageId}, 'Test Package', 5000, 5000, 'EN_ATTENTE')`);

  const opened = await service.open({
    tenantId, stationId, openingFloatFCFA: 50000, operatorName: 'manual', idempotencyKey: key,
  });
  console.log('open', opened);

  const replay = await service.open({
    tenantId, stationId, openingFloatFCFA: 50000, operatorName: 'manual', idempotencyKey: key,
  });
  console.log('replay same', replay.sessionId === opened.sessionId && replay.openedAt === opened.openedAt);

  const payment = await service.payment({
    tenantId, stationId, ticketId, cashReceivedFCFA: 7000, operatorName: 'manual', idempotencyKey: `${key}-pay`,
  });
  console.log('payment', payment);

  const refund = await service.refund({
    tenantId, stationId, parentEntryId: payment.ledgerEntryId, amountFCFA: 2000, reason: 'test', operatorName: 'manual', idempotencyKey: `${key}-ref`,
  });
  console.log('refund', refund);

  const expense = await service.expense({
    tenantId, stationId, category: 'PRODUITS', description: 'test', amountFCFA: 1000, operatorName: 'manual', idempotencyKey: `${key}-exp`,
  });
  console.log('expense', expense);

  const payout = await service.payouts({
    tenantId, stationId,
    payouts: [{ washerId, commissionSettledFCFA: 150, tipFromDrawerFCFA: 500, label: 'test' }],
    operatorName: 'manual', idempotencyKey: `${key}-payout`,
  });
  console.log('payout', payout);

  const closed = await service.close({
    tenantId, stationId, countedCashFCFA: 51350, operatorName: 'manual', idempotencyKey: `${key}-close`,
  });
  console.log('close', closed);

  const history = await service.history({
    tenantId, stationId, stationIds: [stationId], role: 'OWNER', dateFrom: '2020-01-01', dateTo: '2030-01-01',
  });
  console.log('history totals', history.totals);
  console.log('history items', history.items.length, history.items[0]?.entries.length, history.items[0]?.paidTicketsCount);

  const variance = await service.close({
    tenantId, stationId, countedCashFCFA: 51000, operatorName: 'manual', idempotencyKey: `${key}-close2`,
  }).catch((error) => ({ error: error instanceof Error ? error.message : String(error) }));
  console.log('second close', variance);

  const all = await service.history({
    tenantId, stationId: 'ALL', stationIds: [stationId], role: 'OWNER', dateFrom: '2020-01-01', dateTo: '2030-01-01',
  });
  console.log('history ALL items', all.items.length);
} finally {
  try {
    const tableCheck = await db.execute(sql`SELECT to_regclass('cash_ledger_entries') AS table_name`);
    if (tableCheck.rows[0]?.table_name) {
      await db.execute(sql`ALTER TABLE cash_ledger_entries DISABLE TRIGGER trg_cash_ledger_append_only`);
      await db.execute(sql`DELETE FROM cash_refunds WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM washer_payouts WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM cash_ledger_entries WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM cash_idempotency_records WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM cash_expenses WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM cash_sessions WHERE tenant_id = ${tenantId}`);
      await db.execute(sql`DELETE FROM wash_tickets WHERE id = ${ticketId}`);
      await db.execute(sql`DELETE FROM washers WHERE id = ${washerId}`);
      await db.execute(sql`DELETE FROM service_packages WHERE id = ${packageId}`);
      await db.execute(sql`DELETE FROM stations WHERE id = ${stationId}`);
      await db.execute(sql`DELETE FROM tenants WHERE id = ${tenantId}`);
      await db.execute(sql`ALTER TABLE cash_ledger_entries ENABLE TRIGGER trg_cash_ledger_append_only`);
    }
  } catch (cleanupError) {
    console.error('cleanup failed', cleanupError);
  }
  await database.pool.end();}
