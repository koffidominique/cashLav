import "dotenv/config";
import { createDatabase } from "../config/database.js";
import { parseEnv } from "../config/env.js";

const config = parseEnv();
const db = createDatabase(config);

async function main() {
  const keyTables = [
    "tenants",
    "stations",
    "wash_bays",
    "washers",
    "service_packages",
    "services",
    "wash_tickets",
    "cash_sessions",
    "inventory_items",
    "members",
  ];

  console.log("État des données dans la base:\n");

  for (const table of keyTables) {
    const result = await db.executor.query(
      `SELECT COUNT(*) as count FROM ${table}`,
    );
    const count = result.rows[0]?.count ?? 0;
    console.log(`${table}: ${count} enregistrement(s)`);
  }

  const tenants = await db.executor.query(
    "SELECT id, name, status, plan_code FROM tenants",
  );
  console.log("\nTenants existants:");
  tenants.rows.forEach((row) =>
    console.log(`- ${row.name} (${row.status}, plan: ${row.plan_code})`),
  );

  const packages = await db.executor.query(
    "SELECT id, name, prices_fcfa FROM service_packages",
  );
  console.log("\nPackages de service:");
  packages.rows.forEach((row) =>
    console.log(`- ${row.name}: ${JSON.stringify(row.prices_fcfa)}`),
  );

  await db.pool.end();
}

main().catch(console.error);
