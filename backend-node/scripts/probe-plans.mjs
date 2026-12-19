import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const p = await c.query("select code, is_active, entitlements, updated_at from subscription_plans limit 5");
console.log('PLANS', JSON.stringify(p.rows).slice(0,500));
const hasTmRole = await c.query("select column_name from information_schema.columns where table_name='erp_memberships' and column_name in ('role','status')");
console.log('EM ROLE STATUS COLS', JSON.stringify(hasTmRole.rows));
await c.end(); process.exit(0);
