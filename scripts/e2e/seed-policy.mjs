// Seed opérateur minimal pour la validation navigateur : politique STARTER + entitlements complets.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(fileURLToPath(new URL('../../backend-node/package.json', import.meta.url)));
const { Client } = require('pg');

const client = new Client({
  connectionString: 'postgresql://postgres@127.0.0.1:55432/servlavauto_test',
});
await client.connect();
await client.query('BEGIN');
try {
  await client.query(
    `UPDATE subscription_plans
     SET updated_at = NOW(),
         entitlements = '{"maxStations": 5, "maxUsers": 20, "allowCrossStationAnalytics": true, "allowInventoryModule": true, "allowLoyaltyCRM": true, "allowCompensatingRefunds": true}'::jsonb
     WHERE code = 'STARTER'`,
  );
  await client.query(
    `INSERT INTO onboarding_policy (plan_code, subscription_status, duration_days)
     VALUES ('STARTER', 'TRIAL', 30)
     ON CONFLICT DO NOTHING`,
  );
  await client.query('COMMIT');
} catch (error) {
  await client.query('ROLLBACK');
  throw error;
}
const check = await client.query(
  `SELECT code, entitlements->>'allowLoyaltyCRM' AS crm, updated_at IS NOT NULL AS touched
   FROM subscription_plans WHERE code = 'STARTER'`,
);
const policy = await client.query('SELECT plan_code, subscription_status FROM onboarding_policy');
console.log(JSON.stringify({ plan: check.rows, policy: policy.rows }));
await client.end();
