import '../config/load-env.js';
import { Pool } from 'pg';
import { z } from 'zod';

// Read-only schema audit for a target database (including production).
// It never writes; run it before applying migrations, then re-run to confirm.
const env = z.object({ DATABASE_URL: z.string().url() }).parse(process.env);

const EXPECTED_COLUMNS: Record<string, string[]> = {
  tenants: ['slug', 'owner_email', 'plan_code', 'status'],
  stations: ['code', 'commune', 'is_active'],
  wash_bays: ['bay_type', 'status', 'current_ticket_id'],
  washers: ['full_name', 'status'],
  service_packages: ['tenant_id', 'prices_fcfa', 'commission_rate', 'shampoo_ml', 'wax_ml', 'rim_cleaner_ml'],
  services: ['tenant_id', 'station_id', 'price_fcfa', 'is_active'],
  wash_tickets: ['ticket_number', 'license_plate', 'vehicle_model', 'category', 'client_name', 'client_phone',
    'package_id', 'package_name', 'extra_options', 'status', 'base_price_fcfa', 'options_price_fcfa',
    'discount_fcfa', 'total_fcfa', 'is_loyalty_free', 'bay_id', 'washer_id', 'started_at', 'paid_at',
    'washer_commission_fcfa', 'cancel_reason'],
  customers_loyalty: ['license_plate', 'client_name', 'client_phone', 'vehicle_model', 'category',
    'wash_count', 'total_spent_fcfa', 'last_visit_at'],
  sms_gateway_configs: ['enabled', 'provider', 'sender_id', 'template_text', 'cost_per_sms_fcfa',
    'simulate_failure_rate_percent', 'updated_at'],
  sms_message_logs: ['station_id', 'ticket_id', 'ticket_number', 'license_plate', 'client_name',
    'recipient_phone', 'carrier_label', 'provider', 'sender_id', 'message_body', 'trigger_type',
    'status', 'gateway_message_id', 'delivery_receipt_code', 'latency_ms', 'cost_fcfa', 'triggered_by'],
  subscription_plans: ['entitlements', 'updated_at'],
  subscriptions: ['plan_code', 'current_period_end'],
  inventory_items: ['sku', 'quantity', 'unit_cost_fcfa'],
  station_consumables: ['tenant_id', 'station_id', 'kind', 'inventory_item_id'],
  shifts: ['start_time', 'end_time', 'updated_by', 'updated_at'],
  leaves: ['leave_type'],
  cash_sessions: ['opened_by', 'total_refunds_fcfa', 'denominations'],
  cash_ledger_entries: ['entry_type', 'direction', 'amount_fcfa', 'idempotency_key'],
  cash_idempotency_records: ['endpoint', 'request_hash', 'response_status'],
  cash_refunds: ['parent_entry_id', 'amount_fcfa'],
  washer_payouts: ['commission_settled_fcfa', 'tip_from_drawer_fcfa'],
  tenant_ticket_counters: ['last_number'],
  idempotency_keys: ['request_hash', 'response_status'],
  erp_memberships: ['station_ids', 'role'],
  tenant_members: ['role', 'status'],
  roles: ['tenant_id', 'slug'],
  role_permissions: ['role_id', 'permission_id'],
  permissions: ['slug'],
  revoked_access_tokens: ['token_hash', 'expires_at'],
  onboarding_policy: ['plan_code', 'subscription_status', 'duration_days'],
};

async function main() {
  const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
  try {
    const columns = await pool.query<{ table_name: string; column_name: string }>(
      `SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`,
    );
    const present = new Map<string, Set<string>>();
    for (const row of columns.rows) {
      if (!present.has(row.table_name)) present.set(row.table_name, new Set());
      present.get(row.table_name)!.add(row.column_name);
    }
    const missingTables = Object.keys(EXPECTED_COLUMNS).filter((table) => !present.has(table));
    const missingColumns: string[] = [];
    for (const [table, wanted] of Object.entries(EXPECTED_COLUMNS)) {
      const actual = present.get(table);
      if (!actual) continue;
      for (const column of wanted) if (!actual.has(column)) missingColumns.push(`${table}.${column}`);
    }
    console.log(`Schema tables present: ${Object.keys(EXPECTED_COLUMNS).length - missingTables.length}/${Object.keys(EXPECTED_COLUMNS).length}`);
    if (missingTables.length) console.error(`Missing tables: ${missingTables.join(', ')}`);
    if (missingColumns.length) console.error(`Missing columns: ${missingColumns.join(', ')}`);
    if (missingTables.length || missingColumns.length) {
      console.error('Schema audit failed: review migrations (001-010) and the documented migration procedure before any write.');
      process.exitCode = 1;
    } else {
      console.log('Schema audit passed: tables and columns required by the complete journey are present.');
    }
  } catch {
    console.error('Database schema verification failed. Check DATABASE_URL, connectivity, and read permissions.');
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();
