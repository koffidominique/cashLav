import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const tm = await c.query("select user_id, tenant_id, role, status, station_ids from tenant_members limit 5");
console.log('TENANT_MEMBERS', JSON.stringify(tm.rows));
const r = await c.query("select id, slug, tenant_id from roles limit 5");
console.log('ROLES', JSON.stringify(r.rows));
await c.end(); process.exit(0);
