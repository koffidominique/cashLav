import { parseEnv } from "../config/env.js";
import { createDatabase } from "../config/database.js";
import { sql } from "drizzle-orm";

const config = parseEnv();

async function testTicketInsert() {
  const { db } = createDatabase(config);

  const body: Record<string, string> = {
    tenantId: "2d3d0fcf-983f-4df3-a603-27b559cf7f63",
    stationId: "a5726147-8126-49ba-a67b-00a5b09792f0",
    vehicleCategory: "BERLINE",
    servicePackageId: "BASIC",
    vehiclePlate: "AB123CD",
    clientName: "Test Client",
  };

  const date = new Date();
  const year = date.getFullYear().toString().slice(-2);
  const month = String(date.getMonth() + 1).padStart(2, "0");

  console.log("Counting existing tickets...");
  const countResult = await db.execute(sql`
    SELECT COUNT(*) as count FROM wash_tickets
    WHERE tenant_id = ${body.tenantId}
    AND DATE(created_at) = CURRENT_DATE
  `);
  console.log("countResult:", countResult.rows);
  const count = Number(countResult.rows[0]?.count ?? 0) + 1;
  const ticketNumber = `TK${year}${month}${String(count).padStart(4, "0")}`;
  console.log("ticketNumber:", ticketNumber);

  console.log("Inserting ticket...");
  const result = await db.execute(sql`
    INSERT INTO wash_tickets (
      tenant_id, station_id, ticket_number, vehicle_plate, vehicle_category,
      service_package_id, wash_bay_id, client_name, client_phone, status, total_amount
    ) VALUES (
      ${body.tenantId}, ${body.stationId}, ${ticketNumber}, ${body.vehiclePlate || null}, ${body.vehicleCategory},
      ${body.servicePackageId}, ${body.washBayId || null}, ${body.clientName || null}, ${body.clientPhone || null}, 'EN_ATTENTE', 0
    )
    RETURNING *
  `);
  console.log("Insert result:", result.rows[0]);
}

testTicketInsert().catch((err) => {
  console.error("Error:", err);
  process.exit(1);
});
