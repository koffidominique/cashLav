import { parseEnv } from "../config/env.js";
import { createDatabase } from "../config/database.js";
import { sql } from "drizzle-orm";

const config = parseEnv();

async function testSnapshot() {
  const { db } = createDatabase(config);
  const stationId = "a5726147-8126-49ba-a67b-00a5b09792f0";

  console.log("🔍 Test snapshot pour station:", stationId);

  const baysResult = await db.execute(
    sql`SELECT * FROM wash_bays WHERE station_id = ${stationId}`,
  );
  console.log("✅ Bays:", baysResult.rows.length, "trovés");
  console.log(baysResult.rows);

  const packagesResult = await db.execute(
    sql`SELECT * FROM service_packages ORDER BY name`,
  );
  console.log("✅ Packages:", packagesResult.rows.length, "trovés");
  console.log(packagesResult.rows);

  const ticketsResult = await db.execute(
    sql`SELECT * FROM wash_tickets WHERE station_id = ${stationId}`,
  );
  console.log("✅ Tickets:", ticketsResult.rows.length, "trovés");
}

testSnapshot().catch(console.error);
