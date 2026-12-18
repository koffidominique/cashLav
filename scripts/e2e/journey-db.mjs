// Volet base de données du parcours navigateur (scripts/e2e/browser-journey.mjs).
// Seed opérateur idempotent + assertions finales sur la base locale de test.
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';

const require = createRequire(new URL('../../backend-node/package.json', import.meta.url));
const { Client } = require('pg');

const PG_URL = process.env.E2E_PG_URL ?? 'postgresql://postgres@127.0.0.1:55432/servlavauto_test';

export const q = async (sql, params = []) => {
  const client = new Client({ connectionString: PG_URL });
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end();
  }
};

/**
 * Ré-applique la politique STARTER + entitlements complets : la suite
 * test:postgres ré-initialise les plans à chaque exécution.
 */
export async function ensurePolicy() {
  await q(
    `UPDATE subscription_plans
     SET updated_at = NOW(),
         entitlements = '{"maxStations": 5, "maxUsers": 20, "allowCrossStationAnalytics": true, "allowInventoryModule": true, "allowLoyaltyCRM": true, "allowCompensatingRefunds": true}'::jsonb
     WHERE code = 'STARTER'`,
  );
  await q(
    `INSERT INTO onboarding_policy (plan_code, subscription_status, duration_days)
     VALUES ('STARTER', 'TRIAL', 30) ON CONFLICT DO NOTHING`,
  );
}

/** Réassigne les référentiels globaux et crée baie/laveur/option/stocks du tenant. */
export async function seedOperator(tenantId, stationId) {
  // Lignes « Package » (déchets d'anciens essais, référencées par des tickets) :
  // tarification complète — le formulaire choisit packages[1] par défaut.
  await q(
    `UPDATE service_packages SET prices_fcfa =
       '{"MOTO":1500,"PICKUP":8000,"BERLINE":5000,"MINICAR":6000,"SUV_4X4":7000}'::jsonb
     WHERE name = 'Package' AND prices_fcfa = '{"BERLINE":5000}'::jsonb`,
  );
  await q(`UPDATE service_packages SET tenant_id = $1`, [tenantId]);
  await q(
    `INSERT INTO wash_bays (id, tenant_id, station_id, name, bay_type, status)
     VALUES ($1, $2, $3, 'Baie 1', 'LAVAGE_AUTO', 'LIBRE')`,
    [randomUUID(), tenantId, stationId],
  );
  await q(
    `INSERT INTO washers (id, tenant_id, station_id, full_name, status)
     VALUES ($1, $2, $3, 'Koffi Traoré', 'DISPONIBLE')`,
    [randomUUID(), tenantId, stationId],
  );
  await q(
    `INSERT INTO services (id, tenant_id, station_id, name, price_fcfa, is_active)
     VALUES ($1, $2, $3, 'Cire de protection', 2000, true)`,
    [randomUUID(), tenantId, stationId],
  );
  for (const [id, sku, name] of [
    ['inv-shampoo-1', 'SHMP-01', 'Shampooing concentré'],
    ['inv-wax-1', 'WAX-01', 'Cire liquide'],
    ['inv-rim-1', 'RIM-01', 'Nettoyant jantes'],
  ]) {
    await q(
      `INSERT INTO inventory_items (id, tenant_id, station_id, sku, name, unit, quantity, min_threshold)
       VALUES ($1, $2, $3, $4, $5, 'L', 50, 10)
       ON CONFLICT (id) DO UPDATE SET tenant_id = EXCLUDED.tenant_id, station_id = EXCLUDED.station_id,
         quantity = 50, updated_at = NOW()`,
      [id, tenantId, stationId, sku, name],
    );
  }
  for (const [kind, item] of [['SHAMPOO', 'inv-shampoo-1'], ['WAX', 'inv-wax-1'], ['RIM_CLEANER', 'inv-rim-1']]) {
    await q(
      `INSERT INTO station_consumables (tenant_id, station_id, kind, inventory_item_id)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (tenant_id, station_id, kind) DO UPDATE SET inventory_item_id = EXCLUDED.inventory_item_id`,
      [tenantId, stationId, kind, item],
    );
  }
}

/** État final attendu : payé + options, annulation motivée, SMS, CRM, grand livre. */
export async function assertJourneyDatabase(ownerEmail) {
  const tenant = (await q(`SELECT id FROM tenants WHERE owner_email = $1`, [ownerEmail])).rows[0];
  if (!tenant) throw new Error('tenant introuvable');
  const t1 = (await q(
    `SELECT status, cancel_reason, base_price_fcfa, options_price_fcfa, discount_fcfa, total_fcfa,
            extra_options, bay_id, washer_id, is_loyalty_free
     FROM wash_tickets WHERE tenant_id = $1 AND license_plate = 'E2E-001-CI'`,
    [tenant.id],
  )).rows[0];
  if (!t1) throw new Error('ticket E2E-001-CI absent');
  if (t1.status !== 'PAYE_ESPECES') throw new Error(`statut payé attendu, obtenu ${t1.status}`);
  if (Number(t1.options_price_fcfa) !== 2000) throw new Error(`options_price_fcfa=2000 attendu, obtenu ${t1.options_price_fcfa}`);
  if (Number(t1.total_fcfa) !== Number(t1.base_price_fcfa) + 2000 - Number(t1.discount_fcfa)) {
    throw new Error(`total incohérent: ${t1.total_fcfa} vs ${t1.base_price_fcfa}+2000-${t1.discount_fcfa}`);
  }
  if (!t1.bay_id || !t1.washer_id) throw new Error('baie/laveur non renseignés sur le ticket payé');
  if (!Array.isArray(t1.extra_options) || t1.extra_options.length !== 1) {
    throw new Error(`extra_options attendu [1 option], obtenu ${JSON.stringify(t1.extra_options)}`);
  }
  const t2 = (await q(
    `SELECT status, cancel_reason FROM wash_tickets WHERE tenant_id = $1 AND license_plate = 'E2E-002-CI'`,
    [tenant.id],
  )).rows[0];
  if (!t2 || t2.status !== 'ANNULE') throw new Error(`ticket 2 attendu ANNULE, obtenu ${t2 && t2.status}`);
  if (!t2.cancel_reason) throw new Error('cancel_reason manquant sur l’annulation');
  const crm = (await q(
    `SELECT client_name, wash_count FROM customers_loyalty WHERE tenant_id = $1 AND license_plate = 'E2E-001-CI'`,
    [tenant.id],
  )).rows[0];
  if (!crm || Number(crm.wash_count) !== 1) throw new Error(`CRM wash_count=1 attendu, obtenu ${crm && crm.wash_count}`);
  const sms = (await q(
    `SELECT status, trigger_type FROM sms_message_logs WHERE tenant_id = $1`,
    [tenant.id],
  )).rows;
  // Dédup : un seul AUTO_VEHICLE_READY par ticket (FINITION, puis null en PRÊT).
  if (sms.length < 2) throw new Error(`au moins 2 SMS attendus (test + auto dédup), obtenu ${sms.length}`);
  if (!sms.some((r) => r.trigger_type === 'GATEWAY_TEST' && r.status === 'DELIVERED')) {
    throw new Error('SMS de test DELIVERED absent');
  }
  if (!sms.some((r) => r.trigger_type === 'AUTO_VEHICLE_READY' && r.status === 'DELIVERED')) {
    throw new Error('SMS automatique DELIVERED absent');
  }
  const pay = (await q(
    `SELECT COUNT(*)::int AS n FROM cash_ledger_entries
     WHERE tenant_id = $1 AND entry_type = 'PAYMENT_IN'`,
    [tenant.id],
  )).rows[0];
  if (pay.n < 1) throw new Error(' entrée PAYMENT_IN absente du grand livre'.trim());
  const bay = (await q(
    `SELECT status FROM wash_bays WHERE tenant_id = $1 AND name = 'Baie 1'`,
    [tenant.id],
  )).rows[0];
  if (bay.status !== 'LIBRE') throw new Error(`baie non libérée après encaissement: ${bay.status}`);
  console.log(`    ticket1=${t1.status} total=${t1.total_fcfa}F (base ${t1.base_price_fcfa} + options ${t1.options_price_fcfa})`);
  console.log(`    ticket2=${t2.status} (${t2.cancel_reason}) | CRM wash_count=${crm.wash_count} | SMS=${sms.length} | PAYMENT=${pay.n}`);
}
