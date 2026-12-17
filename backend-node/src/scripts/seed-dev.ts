import { parseEnv } from "../config/env.js";
import { createDatabase } from "../config/database.js";
import { sql } from "drizzle-orm";

const config = parseEnv();

async function seedDev() {
  const { db } = createDatabase(config);

  console.log("🌱 Seed des données de développement...");

  const tenantResult = await db.execute(sql`
    INSERT INTO tenants (name, status, plan_code)
    VALUES ('Demo Station', 'active', 'standard')
    ON CONFLICT DO NOTHING
    RETURNING id
  `);

  let tenantId;
  if (tenantResult.rows.length > 0) {
    tenantId = tenantResult.rows[0]?.id;
    console.log("✅ Tenant créé, ID:", tenantId);
  } else {
    const existingTenant = await db.execute(
      sql`SELECT id FROM tenants WHERE name = 'Demo Station'`,
    );
    tenantId = existingTenant.rows[0]?.id;
    console.log("✅ Tenant existant trouvé, ID:", tenantId);
  }

  const stationResult = await db.execute(sql`
    INSERT INTO stations (tenant_id, name, is_active)
    VALUES (${tenantId}, 'Station 1', true)
    ON CONFLICT DO NOTHING
    RETURNING id
  `);
  let stationId = stationResult.rows[0]?.id;
  if (!stationId) {
    const existingStation = await db.execute(sql`
      SELECT id FROM stations WHERE tenant_id = ${tenantId} AND name = 'Station 1'
    `);
    stationId = existingStation.rows[0]?.id;
  }
  console.log("✅ Station ID:", stationId);

  await db.execute(sql`
    INSERT INTO wash_bays (tenant_id, station_id, name, bay_type, status)
    VALUES
      (${tenantId}, ${stationId}, 'Bay 1', 'manual', 'available'),
      (${tenantId}, ${stationId}, 'Bay 2', 'auto', 'available'),
      (${tenantId}, ${stationId}, 'Bay 3', 'interior', 'available')
    ON CONFLICT DO NOTHING
  `);
  console.log("✅ Postes de lavage créés");

  await db.execute(sql`
    INSERT INTO washers (tenant_id, station_id, name, role, is_active, pin_hash, hourly_rate)
    VALUES
      (${tenantId}, ${stationId}, 'Jean Dupont', 'cashier', true, 'hash123', '15.50'),
      (${tenantId}, ${stationId}, 'Marie Martin', 'manager', true, 'hash456', '20.00'),
      (${tenantId}, ${stationId}, 'Paul Durand', 'cashier', true, 'hash789', '14.00')
    ON CONFLICT DO NOTHING
  `);
  console.log("✅ Laveurs créés");

  await db.execute(sql`
    INSERT INTO inventory_items (tenant_id, station_id, name, category, quantity, unit, min_threshold, unit_price)
    VALUES
      (${tenantId}, ${stationId}, 'Savon auto', 'chemicals', 50, 'L', 10, '5.00'),
      (${tenantId}, ${stationId}, 'Cire', 'chemicals', 20, 'L', 5, '12.00'),
      (${tenantId}, ${stationId}, 'Microfibre', 'supplies', 100, 'pcs', 20, '2.50'),
      (${tenantId}, ${stationId}, 'Brosses', 'supplies', 30, 'pcs', 10, '8.00'),
      (${tenantId}, ${stationId}, 'Détergent intérieur', 'chemicals', 15, 'L', 5, '7.50')
    ON CONFLICT DO NOTHING
  `);
  console.log("✅ Inventaire créé");

  await db.execute(sql`
    INSERT INTO vehicle_categories (tenant_id, name, price_multiplier, sort_order, is_active)
    VALUES
      (${tenantId}, 'Berline', '1.0', 1, true),
      (${tenantId}, 'SUV', '1.3', 2, true),
      (${tenantId}, 'Van', '1.5', 3, true),
      (${tenantId}, 'Utilitaire', '1.4', 4, true)
    ON CONFLICT DO NOTHING
  `);
  console.log("✅ Catégories véhicules créées");

  await db.execute(sql`
    INSERT INTO services (tenant_id, name, base_price, duration_minutes, category, sort_order, is_active)
    VALUES
      (${tenantId}, 'Lavage extérieur', '15.00', 15, 'basic', 1, true),
      (${tenantId}, 'Lavage intérieur', '25.00', 30, 'interior', 2, true),
      (${tenantId}, 'Lavage complet', '35.00', 45, 'full', 3, true),
      (${tenantId}, 'Cire protection', '20.00', 20, 'protection', 4, true),
      (${tenantId}, 'Nettoyage vitres', '10.00', 10, 'basic', 5, true)
    ON CONFLICT DO NOTHING
  `);
  console.log("✅ Services créés");

  await db.execute(sql`
    INSERT INTO customers_loyalty (tenant_id, phone, name, email, loyalty_points, total_visits)
    VALUES
      (${tenantId}, '+33612345678', 'Client Test 1', 'client1@test.com', 150, 12),
      (${tenantId}, '+33687654321', 'Client Test 2', 'client2@test.com', 75, 6),
      (${tenantId}, '+33611223344', 'Client Test 3', 'client3@test.com', 200, 18)
    ON CONFLICT DO NOTHING
  `);
  console.log("✅ Clients fidèles créés");

  await db.execute(sql`
    INSERT INTO subscription_plans (name, code, price, interval, is_active)
    VALUES
      ('Basic', 'basic', '29.00', 'monthly', true),
      ('Standard', 'standard', '49.00', 'monthly', true),
      ('Premium', 'premium', '99.00', 'monthly', true)
    ON CONFLICT DO NOTHING
  `);
  console.log("✅ Plans d'abonnement créés");

  console.log("\n🎉 Seed terminé !");
  console.log("Tenant ID:", tenantId);
  console.log("Station ID:", stationId);
}

seedDev().catch(console.error);
