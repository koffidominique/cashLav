import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const em = await c.query("select user_id, tenant_id, status, station_ids from erp_memberships limit 5");
console.log('EM', JSON.stringify(em.rows));
await c.end(); process.exit(0);
