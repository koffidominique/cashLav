import { randomUUID } from 'node:crypto';
import { sql } from 'drizzle-orm';
import type { Database } from '../src/config/database.js';

export function localTestUrl(): string {
  const raw = process.env.TEST_PG_URL;
  if (!raw) throw new Error('TEST_PG_URL required');
  const url = new URL(raw);
  if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname) || url.pathname !== '/servlavauto_test' || url.search || url.hash) {
    throw new Error('Concurrency tests require the disposable local servlavauto_test database');
  }
  return raw;
}

export async function ticketFixture(db: Database, amountMl = 0) {
  const tenant = randomUUID(), station = randomUUID(), bayA = randomUUID(), bayB = randomUUID();
  const pkg = `it-${randomUUID()}`, item = `stock-${randomUUID()}`;
  await db.execute(sql`INSERT INTO tenants (id, name) VALUES (${tenant}, 'Concurrency')`);
  await db.execute(sql`INSERT INTO stations (id, tenant_id, name) VALUES (${station}, ${tenant}, 'Station')`);
  await db.execute(sql`INSERT INTO service_packages (id, tenant_id, name, prices_fcfa, shampoo_ml)
    VALUES (${pkg}, ${tenant}, 'Package', '{"BERLINE":5000}'::jsonb, ${amountMl})`);
  await db.execute(sql`INSERT INTO wash_bays (id, tenant_id, station_id, name) VALUES
    (${bayA}, ${tenant}, ${station}, 'A'), (${bayB}, ${tenant}, ${station}, 'B')`);
  if (amountMl) {
    await db.execute(sql`INSERT INTO inventory_items (id, tenant_id, station_id, name, unit, quantity, unit_cost_fcfa)
      VALUES (${item}, ${tenant}, ${station}, 'Shampoo', 'L', 0.100, 1000)`);
    await db.execute(sql`INSERT INTO station_consumables (tenant_id, station_id, kind, inventory_item_id)
      VALUES (${tenant}, ${station}, 'SHAMPOO', ${item})`);
  }
  return { tenant, station, bayA, bayB, pkg, item };
}
