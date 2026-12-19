import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const r = await c.query("select data_type from information_schema.columns where table_name='user_permission_overrides' and column_name in ('user_id','tenant_id')");
console.log('UPO', JSON.stringify(r.rows));
await c.end(); process.exit(0);
