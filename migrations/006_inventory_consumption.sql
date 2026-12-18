-- Legacy 001 only. Associate consumables explicitly; never infer stock from names.
-- Quantity is stored in litres in inventory_items, consumption in millilitres.
ALTER TABLE inventory_items ALTER COLUMN quantity TYPE NUMERIC(12,3);
ALTER TABLE inventory_items ALTER COLUMN min_threshold TYPE NUMERIC(12,3);
CREATE TABLE IF NOT EXISTS station_consumables (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('SHAMPOO', 'WAX', 'RIM_CLEANER')),
  inventory_item_id VARCHAR(100) NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  PRIMARY KEY (tenant_id, station_id, kind)
);
CREATE TABLE IF NOT EXISTS inventory_consumptions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  ticket_id UUID NOT NULL REFERENCES wash_tickets(id) ON DELETE RESTRICT,
  inventory_item_id VARCHAR(100) NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
  quantity_milli_deducted INTEGER NOT NULL CHECK (quantity_milli_deducted > 0),
  cost_fcfa INTEGER NOT NULL CHECK (cost_fcfa >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(ticket_id, inventory_item_id)
);
