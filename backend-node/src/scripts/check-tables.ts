import "dotenv/config";
import { createDatabase } from "../config/database.js";
import { parseEnv } from "../config/env.js";

const config = parseEnv();
const db = createDatabase(config);

async function main() {
  const tables = await db.executor.query(`
    SELECT table_name 
    FROM information_schema.tables 
    WHERE table_schema = 'public' 
    AND table_type = 'BASE TABLE'
    ORDER BY table_name
  `);

  console.log("Tables existantes dans la base de données:");
  tables.rows.forEach((row) => console.log(`- ${row.table_name}`));

  const enums = await db.executor.query(`
    SELECT typname 
    FROM pg_type 
    WHERE typtype = 'e' 
    AND typnamespace = 'pg_catalog'::regnamespace
  `);

  console.log("\nTypes enum existants:");
  enums.rows.forEach((row) => console.log(`- ${row.typname}`));

  await db.pool.end();
}

main().catch(console.error);
