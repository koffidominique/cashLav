import { spawnSync } from 'node:child_process';

const raw = process.env.TEST_PG_URL;
if (!raw) throw new Error('TEST_PG_URL is required; PostgreSQL tests must not silently skip');
const url = new URL(raw);
if (!['postgres:', 'postgresql:'].includes(url.protocol) || !['localhost', '127.0.0.1', '::1', '[::1]'].includes(url.hostname) || url.pathname !== '/servlavauto_test' || url.search || url.hash) {
  throw new Error('Only the local disposable database servlavauto_test is permitted');
}
const result = spawnSync(process.execPath, [
  './node_modules/vitest/vitest.mjs', 'run', '--no-file-parallelism',
  'tests/cash-integration.test.ts', 'tests/postgres-concurrency.test.ts', 'tests/postgres-ticket-transitions.test.ts', 'tests/postgres-journey.test.ts',
], { stdio: 'inherit', env: { ...process.env, RUN_CASH_INTEGRATION: '1', CASH_TEST_DRIVER: 'pg',
  CASH_INTEGRATION_OTHER_STATION: '1', CASH_TEST_DATABASE_URL: raw, RUN_POSTGRES_CONCURRENCY: '1' } });
if (result.error) throw result.error;
process.exit(result.status ?? 1);
