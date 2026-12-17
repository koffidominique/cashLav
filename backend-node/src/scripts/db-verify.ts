import '../config/load-env.js';
import { Pool } from '@neondatabase/serverless';
import { z } from 'zod';

const env = z.object({ DATABASE_URL: z.string().url() }).parse(process.env);
const expectedCoreTables = [
  'tenants', 'stations', 'wash_bays', 'washers', 'service_packages', 'vehicle_categories',
  'services', 'wash_tickets', 'cash_sessions', 'cash_expenses', 'inventory_items',
  'customers_loyalty', 'sms_gateway_configs', 'sms_message_logs', 'members', 'shifts',
  'leaves', 'analytics_events', 'subscription_plans', 'subscriptions', 'subscription_requests',
  'support_tickets', 'support_ticket_messages',
] as const;
const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });

try {
  const result = await pool.query<{ table_name: string; present: boolean }>(
    `SELECT table_name, to_regclass(format('%I.%I', 'public', table_name)) IS NOT NULL AS present
       FROM unnest($1::text[]) AS expected(table_name)
      ORDER BY table_name`,
    [expectedCoreTables],
  );
  const missing = result.rows.filter((row) => !row.present).map((row) => row.table_name);
  const present = result.rows.filter((row) => row.present).length;
  console.log(`Core schema tables present: ${present}/${expectedCoreTables.length}`);
  if (missing.length) {
    console.error(`Missing tables: ${missing.join(', ')}`);
    process.exitCode = 1;
  }
} catch {
  console.error('Database schema verification failed. Check DATABASE_URL, connectivity, and read permissions.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
