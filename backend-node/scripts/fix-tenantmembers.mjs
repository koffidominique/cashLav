import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
// tenant_members.user_id is TEXT but erp_memberships.user_id is UUID -> cast
const r = await c.query(`SELECT count(*) FROM tenant_members tm JOIN erp_memberships em ON em.user_id::text = tm.user_id AND em.tenant_id = tm.tenant_id`);
console.log('joinable', r.rows[0]);
await c.end(); process.exit(0);
