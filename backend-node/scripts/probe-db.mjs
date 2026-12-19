import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const t = await c.query("select table_name from information_schema.tables where table_schema='public' order by 1");
console.log(t.rows.map(r=>r.table_name).join(','));
await c.end(); process.exit(0);
