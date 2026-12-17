import { parseEnv } from "../config/env.js";
import { createDatabase } from "../config/database.js";
import { sql } from "drizzle-orm";

const config = parseEnv();

async function checkSchema() {
  const { db } = createDatabase(config);

  const result = await db.execute(sql`
    SELECT column_name, data_type, is_nullable 
    FROM information_schema.columns 
    WHERE table_name = 'wash_tickets'
    ORDER BY ordinal_position
  `);

  console.log("wash_tickets columns:");
  result.rows.forEach((col) => {
    console.log(
      `  ${col.column_name}: ${col.data_type} (nullable: ${col.is_nullable})`,
    );
  });
}

checkSchema().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
