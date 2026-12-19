import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const r = await c.query('select "userId", length(password) as pwlen, "createdAt" from neon_auth.account order by "createdAt" desc limit 6');
console.log(JSON.stringify(r.rows));
await c.end(); process.exit(0);
