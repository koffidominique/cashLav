-- Legacy 001 + 003-006 only. New nullable columns require explicit backfill;
-- do not invent subscription rights, station identifiers, or planning details.
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS slug TEXT,
  ADD COLUMN IF NOT EXISTS owner_email TEXT,
  ADD COLUMN IF NOT EXISTS app_name TEXT, ADD COLUMN IF NOT EXISTS app_logo TEXT;
ALTER TABLE stations ADD COLUMN IF NOT EXISTS code TEXT,
  ADD COLUMN IF NOT EXISTS commune TEXT, ADD COLUMN IF NOT EXISTS receipt_footer TEXT,
  ADD COLUMN IF NOT EXISTS default_opening_float_fcfa INTEGER;
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS entitlements JSONB,
  ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS sku TEXT;
ALTER TABLE washers ADD COLUMN IF NOT EXISTS team_role TEXT, ADD COLUMN IF NOT EXISTS rotation_group TEXT;
ALTER TABLE shifts ADD COLUMN IF NOT EXISTS start_time TEXT, ADD COLUMN IF NOT EXISTS end_time TEXT,
  ADD COLUMN IF NOT EXISTS check_in_time TEXT, ADD COLUMN IF NOT EXISTS note TEXT,
  ADD COLUMN IF NOT EXISTS updated_by TEXT, ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ;
ALTER TABLE leaves ADD COLUMN IF NOT EXISTS leave_type TEXT, ADD COLUMN IF NOT EXISTS reviewed_by TEXT;
