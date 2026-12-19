import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const cols = await c.query("select table_name, column_name from information_schema.columns where table_name in ('erp_memberships','roles','onboarding_policy') order by table_name, ordinal_position");
console.log(cols.rows.map(r=>`${r.table_name}.${r.column_name}`).join(', '));
const op = await c.query("select * from onboarding_policy limit 2").catch(e=>({rows:[e.message]}));
console.log('POLICY', JSON.stringify(op.rows).slice(0,400));
await c.end(); process.exit(0);
