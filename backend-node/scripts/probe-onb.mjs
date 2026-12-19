import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
// check what the provisioner inserted (maybe tenant exists but tenant_members failed due to uuid/text)
const t = await c.query("select id, name, owner_email, created_at from tenants where owner_email like 'demo.owner2%' ");
console.log('TENANTS', JSON.stringify(t.rows));
const s = await c.query("select id, tenant_id, name from stations where name='Station Demo'");
console.log('STATIONS', JSON.stringify(s.rows));
await c.end(); process.exit(0);
