import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const em = await c.query("select user_id, tenant_id, status from erp_memberships limit 5");
console.log('EM', JSON.stringify(em.rows));
const tm = await c.query("select user_id, tenant_id, role, status from tenant_members limit 5");
console.log('TM', JSON.stringify(tm.rows));
await c.end(); process.exit(0);
