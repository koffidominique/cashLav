import '../config/load-env.js';
import { Pool } from '@neondatabase/serverless';
import { z } from 'zod';

const env = z.object({ DATABASE_URL: z.string().url() }).parse(process.env);
const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });

try {
  const check = await pool.query<{ tracked: boolean }>(
    "SELECT to_regclass('drizzle.__drizzle_migrations') IS NOT NULL AS tracked",
  );
  if (!check.rows[0]?.tracked) {
    console.log('No Drizzle migration tracking table found (no Node migrations applied).');
  } else {
    const result = await pool.query<{ total: string; latest: string | null }>(
      'SELECT count(*)::text AS total, max(created_at)::text AS latest FROM drizzle.__drizzle_migrations',
    );
    console.log(`Applied Node migrations: ${result.rows[0]?.total ?? '0'}; latest: ${result.rows[0]?.latest ?? 'none'}`);
  }
} catch {
  console.error('Could not read the Drizzle migration state. Verify DATABASE_URL and database permissions.');
  process.exitCode = 1;
} finally {
  await pool.end();
}
