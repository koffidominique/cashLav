-- Migration 002: Architecture Multi-Tenant, Grand Livre Irréversible, Entitlements SaaS & RLS

CREATE TABLE IF NOT EXISTS subscription_plans (
  code TEXT PRIMARY KEY, -- STARTER, BUSINESS, ENTERPRISE
  name TEXT NOT NULL,
  monthly_price_fcfa BIGINT NOT NULL CHECK (monthly_price_fcfa >= 0),
  entitlements JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS tenants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  plan_code TEXT NOT NULL REFERENCES subscription_plans(code),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'SUSPENDED', 'TRIAL')),
  owner_email TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS stations (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code TEXT NOT NULL,
  name TEXT NOT NULL,
  commune TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS subscriptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  plan_code TEXT NOT NULL REFERENCES subscription_plans(code),
  status TEXT NOT NULL CHECK (status IN ('ACTIVE', 'EXPIRED', 'SUSPENDED')),
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS subscription_payments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  plan_code TEXT NOT NULL REFERENCES subscription_plans(code),
  amount_fcfa BIGINT NOT NULL CHECK (amount_fcfa >= 0),
  period_label TEXT NOT NULL,
  reference TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  paid_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Grand livre financier strictement append-only (aucune suppression ni modification)
CREATE TABLE IF NOT EXISTS cash_ledger_entries (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  station_id UUID NOT NULL REFERENCES stations(id),
  session_id UUID NOT NULL,
  ticket_id UUID NULL,
  entry_type TEXT NOT NULL CHECK (entry_type IN ('OPENING_FLOAT', 'PAYMENT_IN', 'EXPENSE_OUT', 'REFUND_OUT', 'COMPENSATION_ADJUSTMENT')),
  direction TEXT NOT NULL CHECK (direction IN ('IN', 'OUT')),
  amount_fcfa BIGINT NOT NULL CHECK (amount_fcfa > 0),
  cash_received_fcfa BIGINT NOT NULL DEFAULT 0,
  change_returned_fcfa BIGINT NOT NULL DEFAULT 0,
  reason TEXT NOT NULL,
  parent_entry_id UUID NULL REFERENCES cash_ledger_entries(id),
  idempotency_key TEXT NOT NULL,
  operator_name TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, idempotency_key)
);

CREATE OR REPLACE FUNCTION forbid_ledger_mutation()
RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'Les écritures du grand livre financier sont irréversibles. Créez une écriture compensatoire.';
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_cash_ledger_immutable ON cash_ledger_entries;
CREATE TRIGGER trg_cash_ledger_immutable
BEFORE UPDATE OR DELETE ON cash_ledger_entries
FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

-- Prévention des doubles déductions de stock par événement de consommation
CREATE TABLE IF NOT EXISTS inventory_consumptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  station_id UUID NOT NULL REFERENCES stations(id),
  order_id UUID NOT NULL,
  inventory_item_id TEXT NOT NULL,
  quantity_deducted NUMERIC(10,2) NOT NULL CHECK (quantity_deducted >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (order_id, inventory_item_id)
);

CREATE TABLE IF NOT EXISTS idempotency_records (
  tenant_id UUID NOT NULL REFERENCES tenants(id),
  idempotency_key TEXT NOT NULL,
  endpoint TEXT NOT NULL,
  response_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NULL,
  station_id UUID NULL,
  actor_email TEXT NOT NULL,
  actor_role TEXT NOT NULL,
  action TEXT NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Row Level Security (isolation stricte via SET LOCAL app.tenant_id)
ALTER TABLE stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_consumptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE idempotency_records ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenant_isolation_stations ON stations;
CREATE POLICY tenant_isolation_stations ON stations
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS tenant_isolation_ledger ON cash_ledger_entries;
CREATE POLICY tenant_isolation_ledger ON cash_ledger_entries
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS tenant_isolation_consumptions ON inventory_consumptions;
CREATE POLICY tenant_isolation_consumptions ON inventory_consumptions
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);

DROP POLICY IF EXISTS tenant_isolation_idempotency ON idempotency_records;
CREATE POLICY tenant_isolation_idempotency ON idempotency_records
  USING (tenant_id = NULLIF(current_setting('app.tenant_id', true), '')::uuid);
