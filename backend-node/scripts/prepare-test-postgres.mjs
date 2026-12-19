// Deliberately restricted to a new local database; never use against deployment data.
import { readFile } from 'node:fs/promises';
import { Client } from 'pg';

const raw = process.env.TEST_PG_URL;
if (!raw) throw new Error('TEST_PG_URL is required');
const url = new URL(raw);
if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname) || url.pathname !== '/servlavauto_test' || url.search || url.hash) {
  throw new Error('Only the local disposable database servlavauto_test is permitted');
}
const client = new Client({ connectionString: raw });
await client.connect();
try {
  const existing = await client.query(`SELECT count(*)::int AS count FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p','v','m','S')`);
  if (existing.rows[0].count !== 0) throw new Error('Test database is not empty; refusing to apply migrations');
  const schemas = await client.query(`SELECT nspname FROM pg_namespace WHERE nspname NOT IN ('public','information_schema') AND nspname NOT LIKE 'pg_%'`);
  if (schemas.rowCount !== 0) throw new Error('Test database contains application schemas; refusing to apply migrations');
  await client.query('BEGIN');
  try {
    await client.query('CREATE SCHEMA auth');
    for (const file of [
    '001_init_schema.sql', '002_node_tickets_numbering_idempotency.sql', '003_cash_ledger.sql',
    '004_erp_memberships.sql', '005_service_package_tenant.sql', '006_inventory_consumption.sql',
    '007_workspace_contract.sql', '008_onboarding_policy.sql', '009_ticket_cancel_reason.sql', '010_auth_token_revocations.sql',
  ]) {
    await client.query(await readFile(new URL(`../../migrations/${file}`, import.meta.url), 'utf8'));
      console.log(`Prepared ${file}`);
    }
    await client.query('COMMIT');
    console.log('Migrations committed to empty local test database');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  }
} finally { await client.end(); }
