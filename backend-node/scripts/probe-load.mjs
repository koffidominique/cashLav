import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
// row from memberships: station 2fafff5d... check is_active
const s = await c.query("select id, tenant_id, is_active from stations where id='2fafff5d-f8c8-4b56-ab73-85372e698ed9'");
console.log('STATION', JSON.stringify(s.rows));
const t = await c.query("select id, status from tenants where id='661d9881-3787-4885-81e8-3ec5cb77181c'");
console.log('TENANT', JSON.stringify(t.rows));
await c.end(); process.exit(0);
