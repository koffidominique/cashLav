import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
const r = await c.query('select "accountId", (password is not null) as haspw, "providerId" from neon_auth.account where "userId" = $1', ['2c69a455-2ffe-480e-8882-e8625eb475ee']);
console.log(JSON.stringify(r.rows));
await c.end(); process.exit(0);
