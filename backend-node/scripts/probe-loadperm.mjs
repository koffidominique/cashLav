import { Client } from 'pg';
const c = new Client({ connectionString: 'postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require' });
await c.connect();
try {
const r = await c.query(`SELECT s.id::text AS station_id
   FROM stations s
  WHERE s.tenant_id = $1::uuid
    AND s.is_active = TRUE
    AND ($4::boolean OR s.id = $2::uuid OR s.id = ANY($3::uuid[]))
  ORDER BY s.id`, ['661d9881-3787-4885-81e8-3ec5cb77181c','2fafff5d-f8c8-4b56-ab73-85372e698ed9',['2fafff5d-f8c8-4b56-ab73-85372e698ed9'],false]);
console.log('STATIONS', JSON.stringify(r.rows));
} catch(e){ console.log('ERR', e.message, 'POS', e.position); }
try {
const p = await c.query(`SELECT p.slug
   FROM permissions p
   LEFT JOIN user_permission_overrides uo
     ON uo.permission_id = p.id
    AND uo.user_id = $1::uuid
    AND uo.tenant_id = $2::uuid
  WHERE COALESCE(
    uo.allowed,
    EXISTS (
      SELECT 1 FROM erp_memberships em
        JOIN roles r ON r.tenant_id = em.tenant_id
        JOIN role_permissions rp ON rp.role_id = r.id
        JOIN permissions granted ON granted.id = rp.permission_id
       WHERE em.user_id = $1::uuid AND em.tenant_id = $2::uuid
         AND (LOWER(r.slug) = LOWER($3) OR LOWER(r.slug) = LOWER($4))
         AND granted.id = p.id
    )
  ) = TRUE
  ORDER BY p.slug`, ['923d975f-b64e-49c5-8e44-a3bf6a09c683','661d9881-3787-4885-81e8-3ec5cb77181c','OWNER','OWNER']);
console.log('PERMS', p.rows.length);
} catch(e){ console.log('ERR2', e.message, 'POS', e.position); }
await c.end(); process.exit(0);
