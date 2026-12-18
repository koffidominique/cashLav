import { sql } from 'drizzle-orm';
import type { Database } from '../../config/database.js';

const schemaPromises = new WeakMap<object, Promise<void>>();

const statements: string[] = [
  `CREATE TABLE IF NOT EXISTS cash_ledger_entries (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE,
    ticket_id UUID REFERENCES wash_tickets(id) ON DELETE SET NULL,
    entry_type TEXT NOT NULL CHECK (entry_type IN (
      'OPENING_FLOAT', 'PAYMENT_IN', 'EXPENSE_OUT', 'REFUND_OUT', 'COMPENSATION_ADJUSTMENT'
    )),
    direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
    amount_fcfa INTEGER NOT NULL CHECK (amount_fcfa > 0),
    cash_received_fcfa INTEGER NOT NULL DEFAULT 0,
    change_returned_fcfa INTEGER NOT NULL DEFAULT 0,
    expense_category TEXT,
    washer_id UUID REFERENCES washers(id) ON DELETE SET NULL,
    reason TEXT NOT NULL,
    parent_entry_id UUID REFERENCES cash_ledger_entries(id) ON DELETE SET NULL,
    idempotency_key TEXT NOT NULL,
    operator_name TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  'CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_ledger_idempotency ON cash_ledger_entries (tenant_id, idempotency_key)',
  'CREATE INDEX IF NOT EXISTS idx_cash_ledger_session ON cash_ledger_entries (session_id, created_at)',
  'CREATE INDEX IF NOT EXISTS idx_cash_ledger_ticket ON cash_ledger_entries (ticket_id)',
  'CREATE INDEX IF NOT EXISTS idx_cash_ledger_parent ON cash_ledger_entries (parent_entry_id)',
  `CREATE UNIQUE INDEX IF NOT EXISTS uq_cash_session_open ON cash_sessions (tenant_id, station_id) WHERE UPPER(status) NOT IN ('CLOTUREE', 'CLOSED', 'FERMEE', 'FERMÉE')`,
  `CREATE TABLE IF NOT EXISTS cash_idempotency_records (
    key TEXT PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    endpoint TEXT NOT NULL,
    request_hash TEXT NOT NULL,
    response_status INTEGER NOT NULL DEFAULT 0,
    response_body JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  'CREATE INDEX IF NOT EXISTS idx_cash_idempotency_lookup ON cash_idempotency_records (tenant_id, endpoint, request_hash, created_at)',
  `CREATE TABLE IF NOT EXISTS washer_payouts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE,
    washer_id UUID NOT NULL REFERENCES washers(id) ON DELETE RESTRICT,
    commission_settled_fcfa INTEGER NOT NULL CHECK (commission_settled_fcfa >= 0),
    tip_from_drawer_fcfa INTEGER NOT NULL CHECK (tip_from_drawer_fcfa >= 0),
    note TEXT,
    ledger_entry_id UUID REFERENCES cash_ledger_entries(id) ON DELETE RESTRICT,
    idempotency_key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE (tenant_id, idempotency_key)
  )`,
  'CREATE INDEX IF NOT EXISTS idx_washer_payouts_session ON washer_payouts (session_id)',
  `CREATE TABLE IF NOT EXISTS cash_refunds (
    id UUID PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE,
    parent_entry_id UUID NOT NULL REFERENCES cash_ledger_entries(id) ON DELETE RESTRICT,
    amount_fcfa INTEGER NOT NULL CHECK (amount_fcfa > 0),
    reason TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
  )`,
  `ALTER TABLE cash_sessions
     ADD COLUMN IF NOT EXISTS opened_by TEXT,
     ADD COLUMN IF NOT EXISTS closed_by TEXT,
     ADD COLUMN IF NOT EXISTS total_refunds_fcfa INTEGER NOT NULL DEFAULT 0,
     ADD COLUMN IF NOT EXISTS denominations JSONB`,
  `CREATE OR REPLACE FUNCTION prevent_cash_ledger_mutation() RETURNS trigger
   LANGUAGE plpgsql AS $$
   BEGIN
     RAISE EXCEPTION 'cash_ledger_entries is append-only';
   END;
   $$`,
  'DROP TRIGGER IF EXISTS trg_cash_ledger_append_only ON cash_ledger_entries',
  `CREATE TRIGGER trg_cash_ledger_append_only
     BEFORE UPDATE OR DELETE ON cash_ledger_entries
     FOR EACH ROW EXECUTE FUNCTION prevent_cash_ledger_mutation()`,
];

export function ensureCashSchema(db: Database): Promise<void> {
  const existing = schemaPromises.get(db);
  if (existing) return existing;
  const promise = (async () => {
    for (const statement of statements) {
      await db.execute(sql.raw(statement));
    }
  })().catch((error) => {
    schemaPromises.delete(db);
    throw error;
  });
  schemaPromises.set(db, promise);
  return promise;
}