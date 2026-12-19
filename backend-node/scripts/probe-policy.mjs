import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const p = await c.query("select code, is_active, entitlements, updated_at from subscription_plans");
console.log('PLANS', JSON.stringify(p.rows).slice(0,600));
const o = await c.query("select * from onboarding_policy");
console.log('POLICY', JSON.stringify(o.rows));
await c.end(); process.exit(0);
