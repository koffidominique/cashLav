import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const cols = await c.query("select column_name, data_type, is_nullable from information_schema.columns where table_name='roles' order by ordinal_position");
console.log(cols.rows.map(r=>`${r.column_name}:${r.data_type}:null=${r.is_nullable}`).join(', '));
const u = await c.query("select conname, pg_get_constraintdef(oid) from pg_constraint where conrelid='roles'::regclass");
console.log(JSON.stringify(u.rows));
await c.end(); process.exit(0);
