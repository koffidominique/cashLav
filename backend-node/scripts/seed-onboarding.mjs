import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
await c.query(`UPDATE subscription_plans SET entitlements = $1::jsonb, updated_at = NOW() WHERE code = 'STARTER' AND is_active = TRUE`, [JSON.stringify({
  maxStations: 2, maxUsers: 5, allowCrossStationAnalytics: false, allowInventoryModule: true, allowLoyaltyCRM: true, allowCompensatingRefunds: true,
})]);
await c.query(`INSERT INTO onboarding_policy (singleton, plan_code, subscription_status, duration_days) VALUES (TRUE, 'STARTER', 'TRIAL', 14) ON CONFLICT (singleton) DO NOTHING`);
const o = await c.query("select * from onboarding_policy");
console.log('POLICY', JSON.stringify(o.rows));
await c.end(); process.exit(0);
