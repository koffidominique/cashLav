import { parseEnv } from "../config/env.js";
import { createDatabase } from "../config/database.js";
import { sql } from "drizzle-orm";

const config = parseEnv();

async function testRoute() {
  const { db } = createDatabase(config);
  const stationId = "a5726147-8126-49ba-a67b-00a5b09792f0";

  console.log("Testing route logic...");

  const baysResult = await db.execute(
    sql`SELECT * FROM wash_bays WHERE station_id = ${stationId}`,
  );
  console.log("baysResult:", typeof baysResult, baysResult);
  console.log("baysResult.rows:", baysResult.rows);

  const packagesResult = await db.execute(
    sql`SELECT * FROM service_packages ORDER BY name`,
  );
  console.log("packagesResult.rows:", packagesResult.rows);

  const response = {
    bays: baysResult.rows,
    packages: packagesResult.rows,
    tickets: [],
  };

  console.log("response object:", JSON.stringify(response, null, 2));
}

testRoute().catch(console.error);
