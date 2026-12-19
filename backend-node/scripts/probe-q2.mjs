import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
try {
const r = await c.query(`SELECT em.tenant_id::text AS tenant_id,
              em.station_id::text AS station_id,
              COALESCE(em.station_ids, '{}'::uuid[])::text[] AS station_ids,
              em.role AS legacy_role,
              tm.role AS current_role
         FROM erp_memberships em
         JOIN tenant_members tm ON tm.user_id = em.user_id AND tm.tenant_id = em.tenant_id
         JOIN tenants t ON t.id = em.tenant_id
        WHERE em.user_id = $1::uuid
          AND tm.status = 'ACTIVE'
          AND t.status = 'ACTIVE'
        ORDER BY em.tenant_id`, ['923d975f-b64e-49c5-8e44-a3bf6a09c683']);
console.log('ROWS', JSON.stringify(r.rows));
} catch(e) { console.log('ERR', e.message, 'HINT:', e.hint, 'POS:', e.position); }
await c.end(); process.exit(0);
