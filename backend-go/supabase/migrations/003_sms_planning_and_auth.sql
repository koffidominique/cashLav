-- SMS simulé, planning hebdomadaire et rattachement Auth (idempotent).
ALTER TABLE wash_bays ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id), ADD COLUMN IF NOT EXISTS station_id UUID REFERENCES stations(id);
ALTER TABLE washers ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id), ADD COLUMN IF NOT EXISTS station_id UUID REFERENCES stations(id), ADD COLUMN IF NOT EXISTS team_role TEXT NOT NULL DEFAULT 'LAVEUR' CHECK (team_role IN ('LAVEUR','CHEF_EQUIPE')), ADD COLUMN IF NOT EXISTS rotation_group TEXT NOT NULL DEFAULT 'EQUIPE_A' CHECK (rotation_group IN ('EQUIPE_A','EQUIPE_B','POLYVALENT'));
ALTER TABLE wash_tickets ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id), ADD COLUMN IF NOT EXISTS station_id UUID REFERENCES stations(id);
ALTER TABLE cash_sessions ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id), ADD COLUMN IF NOT EXISTS station_id UUID REFERENCES stations(id);
ALTER TABLE inventory_items ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id), ADD COLUMN IF NOT EXISTS station_id UUID REFERENCES stations(id);
CREATE INDEX IF NOT EXISTS idx_washers_tenant_station ON washers(tenant_id, station_id);
CREATE INDEX IF NOT EXISTS idx_wash_tickets_tenant_station ON wash_tickets(tenant_id, station_id);
CREATE INDEX IF NOT EXISTS idx_wash_bays_tenant_station ON wash_bays(tenant_id, station_id);

CREATE TABLE IF NOT EXISTS erp_memberships (
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID REFERENCES stations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('SUPERADMIN','TENANT_ADMIN','STATION_MANAGER','CASHIER')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_erp_memberships_tenant ON erp_memberships(tenant_id);

CREATE TABLE IF NOT EXISTS sms_gateway_configs (
  tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  provider TEXT NOT NULL DEFAULT 'ORANGE_CI_SMS' CHECK (provider IN ('ORANGE_CI_SMS','MTN_CI_SMS','MOOV_CI_SMS','LAFRICAINEMOBILE_CI')),
  sender_id TEXT NOT NULL DEFAULT 'IVOIREWASH' CHECK (sender_id ~ '^[A-Za-z0-9_-]{1,11}$'),
  template_text TEXT NOT NULL DEFAULT 'Bonjour {client}, votre véhicule {modele} ({plaque}) est prêt à la station {station}. Ticket {ticket} · Total : {montant}. Merci de votre confiance !',
  cost_per_sms_fcfa INTEGER NOT NULL DEFAULT 25 CHECK (cost_per_sms_fcfa >= 0),
  simulate_failure_rate_percent INTEGER NOT NULL DEFAULT 0 CHECK (simulate_failure_rate_percent BETWEEN 0 AND 100),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS sms_message_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  ticket_id UUID REFERENCES wash_tickets(id) ON DELETE SET NULL,
  ticket_number TEXT, license_plate TEXT,
  client_name TEXT NOT NULL, recipient_phone TEXT NOT NULL, carrier_label TEXT NOT NULL,
  provider TEXT NOT NULL CHECK (provider IN ('ORANGE_CI_SMS','MTN_CI_SMS','MOOV_CI_SMS','LAFRICAINEMOBILE_CI')),
  sender_id TEXT NOT NULL, message_body TEXT NOT NULL,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('AUTO_VEHICLE_READY','MANUAL_RESEND','GATEWAY_TEST')),
  status TEXT NOT NULL CHECK (status IN ('DELIVERED','FAILED')),
  gateway_message_id TEXT NOT NULL, delivery_receipt_code TEXT NOT NULL,
  latency_ms INTEGER NOT NULL CHECK (latency_ms >= 0), cost_fcfa INTEGER NOT NULL CHECK (cost_fcfa >= 0),
  error_reason TEXT, triggered_by TEXT NOT NULL, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (status <> 'FAILED' OR cost_fcfa = 0)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sms_auto_once ON sms_message_logs(tenant_id,ticket_id) WHERE trigger_type = 'AUTO_VEHICLE_READY' AND ticket_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_sms_station_created ON sms_message_logs(tenant_id,station_id,created_at DESC);

CREATE TABLE IF NOT EXISTS weekly_shift_assignments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  washer_id UUID NOT NULL REFERENCES washers(id) ON DELETE CASCADE,
  week_start_iso DATE NOT NULL, day_index SMALLINT NOT NULL CHECK (day_index BETWEEN 0 AND 6), date_iso DATE NOT NULL,
  shift_type TEXT NOT NULL CHECK (shift_type IN ('MATIN','APRES_MIDI','JOURNEE','REPOS_HEBDO','CONGE_ANNUEL','ABSENCE_JUSTIFIEE','ABSENCE_INJUSTIFIEE')),
  attendance TEXT NOT NULL CHECK (attendance IN ('PLANIFIE','PRESENT','EN_RETARD','ABSENT','CONGE')),
  start_time TEXT NOT NULL CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time TEXT NOT NULL CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  check_in_time TEXT CHECK (check_in_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'), note TEXT,
  updated_by TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id,station_id,washer_id,date_iso),
  CHECK (EXTRACT(ISODOW FROM week_start_iso) = 1 AND date_iso = week_start_iso + day_index)
);
CREATE INDEX IF NOT EXISTS idx_weekly_shifts_week ON weekly_shift_assignments(tenant_id,station_id,week_start_iso);

CREATE TABLE IF NOT EXISTS staff_leave_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  washer_id UUID NOT NULL REFERENCES washers(id) ON DELETE CASCADE,
  leave_type TEXT NOT NULL CHECK (leave_type IN ('CONGE_ANNUEL','PERMISSION_EXCEPTIONNELLE','MALADIE','REPOS_COMPENSATEUR')),
  start_date_iso DATE NOT NULL, end_date_iso DATE NOT NULL CHECK (end_date_iso >= start_date_iso),
  reason TEXT NOT NULL CHECK (length(trim(reason)) > 0),
  status TEXT NOT NULL DEFAULT 'EN_ATTENTE' CHECK (status IN ('EN_ATTENTE','APPROUVE','REFUSE')),
  reviewed_by TEXT, created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (end_date_iso - start_date_iso < 366)
);
CREATE INDEX IF NOT EXISTS idx_staff_leaves_station ON staff_leave_requests(tenant_id,station_id,created_at DESC);

CREATE OR REPLACE FUNCTION erp_claim_tenant_id() RETURNS UUID LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN COALESCE(auth.jwt()->'app_metadata'->>'tenant_id', auth.jwt()->>'tenant_id', current_setting('app.tenant_id',true)) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN COALESCE(auth.jwt()->'app_metadata'->>'tenant_id', auth.jwt()->>'tenant_id', current_setting('app.tenant_id',true))::uuid END;
$$;
CREATE OR REPLACE FUNCTION erp_claim_station_id() RETURNS UUID LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN COALESCE(auth.jwt()->'app_metadata'->>'station_id', auth.jwt()->>'station_id', current_setting('app.station_id',true)) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN COALESCE(auth.jwt()->'app_metadata'->>'station_id', auth.jwt()->>'station_id', current_setting('app.station_id',true))::uuid END;
$$;

ALTER TABLE erp_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_gateway_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_message_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE weekly_shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE staff_leave_requests ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS erp_membership_self ON erp_memberships;
CREATE POLICY erp_membership_self ON erp_memberships FOR SELECT TO authenticated USING (user_id = auth.uid());
DROP POLICY IF EXISTS sms_config_tenant ON sms_gateway_configs;
CREATE POLICY sms_config_tenant ON sms_gateway_configs FOR SELECT TO authenticated USING (tenant_id = erp_claim_tenant_id());
DROP POLICY IF EXISTS sms_logs_station ON sms_message_logs;
CREATE POLICY sms_logs_station ON sms_message_logs FOR SELECT TO authenticated USING (tenant_id = erp_claim_tenant_id() AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id()));
DROP POLICY IF EXISTS shifts_station ON weekly_shift_assignments;
CREATE POLICY shifts_station ON weekly_shift_assignments FOR SELECT TO authenticated USING (tenant_id = erp_claim_tenant_id() AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id()));
DROP POLICY IF EXISTS leaves_station ON staff_leave_requests;
CREATE POLICY leaves_station ON staff_leave_requests FOR SELECT TO authenticated USING (tenant_id = erp_claim_tenant_id() AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id()));
