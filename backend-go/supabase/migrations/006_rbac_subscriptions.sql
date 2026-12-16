-- Migration 006: RBAC dynamique, entitlements STARTER/PRO, demandes de souscription

-- Mise à jour des codes de plans existants (STARTER, BUSINESS, ENTERPRISE -> STARTER, PRO)
UPDATE subscription_plans SET code = 'STARTER' WHERE code = 'STARTER';
UPDATE subscription_plans SET code = 'PRO' WHERE code IN ('BUSINESS', 'ENTERPRISE');

-- Métadonnées utilisées par le DTO des offres côté application.
ALTER TABLE subscription_plans ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '';

-- Mise à jour des rôles erp_memberships pour inclure OWNER et MANAGER
ALTER TABLE erp_memberships DROP CONSTRAINT IF EXISTS erp_memberships_role_check;
ALTER TABLE erp_memberships ADD CONSTRAINT erp_memberships_role_check
  CHECK (role IN ('SUPERADMIN', 'OWNER', 'MANAGER', 'TENANT_ADMIN', 'STATION_MANAGER', 'CASHIER'));

-- Profils utilisateurs
CREATE TABLE IF NOT EXISTS user_profiles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  auth_user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  phone TEXT,
  avatar_url TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (auth_user_id)
);
CREATE INDEX IF NOT EXISTS idx_user_profiles_auth ON user_profiles(auth_user_id);

-- Membres de tenant (lien utilisateur -> entreprise)
CREATE TABLE IF NOT EXISTS tenant_members (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('OWNER', 'MANAGER')),
  invited_by UUID REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE', 'INVITED', 'SUSPENDED')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, tenant_id)
);
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant ON tenant_members(tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_user ON tenant_members(user_id);

-- Rôles RBAC (défini par le système, étendu par OWNER)
CREATE TABLE IF NOT EXISTS roles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  is_system BOOLEAN NOT NULL DEFAULT FALSE,
  description TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_roles_tenant ON roles(tenant_id);

-- Permissions RBAC
CREATE TABLE IF NOT EXISTS permissions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT,
  category TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Association role <-> permission
CREATE TABLE IF NOT EXISTS role_permissions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  role_id UUID NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  granted_by UUID REFERENCES auth.users(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (role_id, permission_id)
);
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON role_permissions(role_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission ON role_permissions(permission_id);

-- Surcharges de permissions par utilisateur (OWNER peut personnaliser MANAGER)
CREATE TABLE IF NOT EXISTS user_permission_overrides (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  allowed BOOLEAN NOT NULL DEFAULT TRUE,
  granted_by UUID NOT NULL REFERENCES auth.users(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, permission_id)
);
CREATE INDEX IF NOT EXISTS idx_user_permission_overrides_user ON user_permission_overrides(user_id);
CREATE INDEX IF NOT EXISTS idx_user_permission_overrides_tenant ON user_permission_overrides(tenant_id);

-- Journal d'audit des permissions
CREATE TABLE IF NOT EXISTS permission_audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_user_id UUID NOT NULL REFERENCES auth.users(id),
  target_user_id UUID NOT NULL REFERENCES auth.users(id),
  permission_slug TEXT NOT NULL,
  previous_allowed BOOLEAN,
  new_allowed BOOLEAN NOT NULL,
  reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_permission_audit_tenant ON permission_audit_logs(tenant_id);
CREATE INDEX IF NOT EXISTS idx_permission_audit_actor ON permission_audit_logs(actor_user_id);

-- Versions de plans (historique tarifaire)
CREATE TABLE IF NOT EXISTS plan_versions (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  plan_code TEXT NOT NULL REFERENCES subscription_plans(code) ON DELETE CASCADE,
  monthly_price_fcfa BIGINT NOT NULL CHECK (monthly_price_fcfa >= 0),
  entitlements JSONB NOT NULL,
  effective_from TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_to TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_plan_versions_code ON plan_versions(plan_code);

-- Entitlements détaillés par plan
CREATE TABLE IF NOT EXISTS plan_entitlements (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  plan_code TEXT NOT NULL REFERENCES subscription_plans(code) ON DELETE CASCADE,
  feature_key TEXT NOT NULL,
  feature_value JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (plan_code, feature_key)
);
CREATE INDEX IF NOT EXISTS idx_plan_entitlements_code ON plan_entitlements(plan_code);

-- Demandes de souscription (workflow SuperAdmin)
CREATE TABLE IF NOT EXISTS subscription_requests (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL REFERENCES subscription_plans(code),
  amount_fcfa BIGINT NOT NULL CHECK (amount_fcfa >= 0),
  period_label TEXT NOT NULL,
  reference TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'PENDING_REVIEW' CHECK (status IN ('DRAFT', 'PENDING_REVIEW', 'APPROVED', 'ACTIVE', 'EXPIRING_SOON', 'EXPIRED', 'SUSPENDED', 'REJECTED', 'CANCELLED')),
  requested_by UUID NOT NULL REFERENCES auth.users(id),
  reviewed_by UUID REFERENCES auth.users(id),
  reviewed_at TIMESTAMPTZ,
  rejection_reason TEXT,
  activation_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_tenant ON subscription_requests(tenant_id);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_status ON subscription_requests(status);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscription_requests_tenant_active ON subscription_requests(tenant_id) WHERE status IN ('PENDING_REVIEW', 'APPROVED', 'ACTIVE');

-- Événements d'abonnement (historique complet)
CREATE TABLE IF NOT EXISTS subscription_events (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  subscription_id UUID REFERENCES subscriptions(id) ON DELETE SET NULL,
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  event_type TEXT NOT NULL CHECK (event_type IN ('REQUESTED', 'APPROVED', 'REJECTED', 'ACTIVATED', 'RENEWED', 'UPGRADED', 'DOWNGRADED', 'SUSPENDED', 'REACTIVATED', 'EXPIRED', 'CANCELLED')),
  previous_plan_code TEXT REFERENCES subscription_plans(code),
  new_plan_code TEXT REFERENCES subscription_plans(code),
  amount_fcfa BIGINT,
  actor_user_id UUID REFERENCES auth.users(id),
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_subscription_events_tenant ON subscription_events(tenant_id);
CREATE INDEX IF NOT EXISTS idx_subscription_events_type ON subscription_events(event_type);

-- Rattachements utilisateur -> station
CREATE TABLE IF NOT EXISTS station_memberships (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  role TEXT NOT NULL DEFAULT 'MEMBER',
  is_primary BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, station_id)
);
CREATE INDEX IF NOT EXISTS idx_station_memberships_station ON station_memberships(station_id);
CREATE INDEX IF NOT EXISTS idx_station_memberships_user ON station_memberships(user_id);

-- Paramètres de station
CREATE TABLE IF NOT EXISTS station_settings (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  receipt_footer TEXT,
  default_opening_float_fcfa INTEGER NOT NULL DEFAULT 0,
  phone TEXT,
  currency TEXT NOT NULL DEFAULT 'XOF',
  tax_rate_percent NUMERIC(5,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (station_id)
);

-- Remboursements caisse (table dédiée)
CREATE TABLE IF NOT EXISTS cash_refunds (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  session_id UUID NOT NULL,
  parent_entry_id UUID NOT NULL REFERENCES cash_ledger_entries(id),
  amount_fcfa BIGINT NOT NULL CHECK (amount_fcfa > 0),
  reason TEXT NOT NULL,
  recorded_by UUID NOT NULL REFERENCES auth.users(id),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_cash_refunds_session ON cash_refunds(session_id);
CREATE INDEX IF NOT EXISTS idx_cash_refunds_parent ON cash_refunds(parent_entry_id);

-- RLS sur les nouvelles tables
ALTER TABLE user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE permission_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE plan_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE station_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE station_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_refunds ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS user_profiles_self ON user_profiles;
CREATE POLICY user_profiles_self ON user_profiles FOR ALL TO authenticated
  USING (auth_user_id = auth.uid());

DROP POLICY IF EXISTS tenant_members_tenant ON tenant_members;
CREATE POLICY tenant_members_tenant ON tenant_members FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS roles_tenant ON roles;
CREATE POLICY roles_tenant ON roles FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS role_permissions_tenant ON role_permissions;
CREATE POLICY role_permissions_tenant ON role_permissions FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM roles r WHERE r.id = role_permissions.role_id AND r.tenant_id = erp_claim_tenant_id()));

DROP POLICY IF EXISTS user_permission_overrides_tenant ON user_permission_overrides;
CREATE POLICY user_permission_overrides_tenant ON user_permission_overrides FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS permission_audit_logs_tenant ON permission_audit_logs;
CREATE POLICY permission_audit_logs_tenant ON permission_audit_logs FOR SELECT TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS plan_entitlements_read ON plan_entitlements;
CREATE POLICY plan_entitlements_read ON plan_entitlements FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS plan_versions_read ON plan_versions;
CREATE POLICY plan_versions_read ON plan_versions FOR SELECT TO authenticated
  USING (TRUE);

DROP POLICY IF EXISTS subscription_requests_tenant ON subscription_requests;
CREATE POLICY subscription_requests_tenant ON subscription_requests FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS station_memberships_tenant ON station_memberships;
CREATE POLICY station_memberships_tenant ON station_memberships FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM stations s WHERE s.id = station_memberships.station_id AND s.tenant_id = erp_claim_tenant_id()));

DROP POLICY IF EXISTS station_settings_tenant ON station_settings;
CREATE POLICY station_settings_tenant ON station_settings FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM stations s WHERE s.id = station_settings.station_id AND s.tenant_id = erp_claim_tenant_id()));

DROP POLICY IF EXISTS cash_refunds_tenant ON cash_refunds;
CREATE POLICY cash_refunds_tenant ON cash_refunds FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());
