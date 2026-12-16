-- IvoireWash ERP — Schema Supabase (PostgreSQL)
-- Paiement exclusif en especes (FCFA / XOF)

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

CREATE TABLE IF NOT EXISTS wash_bays (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  bay_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'LIBRE' CHECK (status IN ('LIBRE', 'OCCUPEE', 'MAINTENANCE')),
  current_ticket_id UUID NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS washers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  specialty TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'DISPONIBLE' CHECK (status IN ('DISPONIBLE', 'EN_POSTE', 'REPOS')),
  daily_advances_fcfa INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS service_packages (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  duration_minutes INTEGER NOT NULL,
  commission_rate NUMERIC(4,2) NOT NULL DEFAULT 0.30,
  prices_fcfa JSONB NOT NULL,
  shampoo_ml INTEGER NOT NULL DEFAULT 0,
  wax_ml INTEGER NOT NULL DEFAULT 0,
  rim_cleaner_ml INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS customers_loyalty (
  license_plate TEXT PRIMARY KEY,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  vehicle_model TEXT NOT NULL,
  category TEXT NOT NULL,
  wash_count INTEGER NOT NULL DEFAULT 0,
  total_spent_fcfa INTEGER NOT NULL DEFAULT 0,
  last_visit_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS wash_tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_number TEXT NOT NULL UNIQUE,
  license_plate TEXT NOT NULL,
  vehicle_model TEXT NOT NULL,
  category TEXT NOT NULL,
  client_name TEXT NOT NULL,
  client_phone TEXT NOT NULL,
  package_id TEXT NOT NULL REFERENCES service_packages(id),
  package_name TEXT NOT NULL,
  extra_options JSONB NOT NULL DEFAULT '[]'::jsonb,
  bay_id TEXT NULL REFERENCES wash_bays(id),
  washer_id UUID NULL REFERENCES washers(id),
  status TEXT NOT NULL CHECK (status IN ('EN_ATTENTE', 'EN_LAVAGE', 'FINITION', 'PRET_A_ENCAISSER', 'PAYE_ESPECES', 'ANNULE')),
  base_price_fcfa INTEGER NOT NULL,
  options_price_fcfa INTEGER NOT NULL DEFAULT 0,
  discount_fcfa INTEGER NOT NULL DEFAULT 0,
  total_fcfa INTEGER NOT NULL,
  is_loyalty_free BOOLEAN NOT NULL DEFAULT FALSE,
  cash_received_fcfa INTEGER NOT NULL DEFAULT 0,
  change_returned_fcfa INTEGER NOT NULL DEFAULT 0,
  washer_commission_fcfa INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ NULL,
  paid_at TIMESTAMPTZ NULL
);

CREATE TABLE IF NOT EXISTS cash_sessions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ NULL,
  opening_float_fcfa INTEGER NOT NULL,
  total_cash_in_fcfa INTEGER NOT NULL DEFAULT 0,
  total_cash_out_fcfa INTEGER NOT NULL DEFAULT 0,
  expected_cash_fcfa INTEGER NOT NULL,
  counted_cash_fcfa INTEGER NULL,
  variance_fcfa INTEGER NULL,
  status TEXT NOT NULL DEFAULT 'OUVERTE' CHECK (status IN ('OUVERTE', 'CLOTUREE'))
);

CREATE TABLE IF NOT EXISTS cash_expenses (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  session_id UUID NOT NULL REFERENCES cash_sessions(id),
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  amount_fcfa INTEGER NOT NULL CHECK (amount_fcfa > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS inventory_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  unit TEXT NOT NULL,
  quantity NUMERIC(10,2) NOT NULL DEFAULT 0,
  min_threshold NUMERIC(10,2) NOT NULL DEFAULT 0,
  unit_cost_fcfa INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_tickets_status ON wash_tickets(status);
CREATE INDEX IF NOT EXISTS idx_tickets_plate ON wash_tickets(license_plate);
CREATE INDEX IF NOT EXISTS idx_tickets_paid_at ON wash_tickets(paid_at);
