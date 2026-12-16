-- Migration 008: isoler les tarifs par entreprise et fermer les politiques RLS métier.
-- À appliquer après 001–007; ne pas exécuter directement sur un environnement réel
-- sans sauvegarde et revue du rôle SQL utilisé par l'API Go.
-- Le backend Go utilise SUPABASE_DB_URL via database/sql et ne transmet pas les claims
-- JWT PostgreSQL ni app.tenant_id/app.station_id dans toutes ses requêtes. Ces politiques
-- ne suffisent donc pas à protéger ce backend : postgres et service_role contournent RLS,
-- et un rôle sans BYPASSRLS ne verra pas les lignes sans contexte tenant/station explicite.
-- Avant de compter sur RLS côté API, prévoir un rôle dédié non-bypass et propager le
-- périmètre dans chaque transaction; conserver les filtres tenant/station dans le code.

CREATE TABLE IF NOT EXISTS tenant_service_package_settings (
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  package_id TEXT NOT NULL REFERENCES service_packages(id) ON DELETE CASCADE,
  duration_minutes INTEGER NOT NULL CHECK (duration_minutes BETWEEN 5 AND 240),
  commission_rate NUMERIC(4,2) NOT NULL CHECK (commission_rate BETWEEN 0 AND 0.80),
  prices_fcfa JSONB NOT NULL CHECK (jsonb_typeof(prices_fcfa) = 'object'),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (tenant_id, package_id)
);

ALTER TABLE tenant_service_package_settings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_package_settings_scope ON tenant_service_package_settings;
CREATE POLICY tenant_package_settings_scope ON tenant_service_package_settings
  FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id())
  WITH CHECK (tenant_id = erp_claim_tenant_id());

-- Ces tables portent déjà tenant_id/station_id depuis les migrations précédentes,
-- mais n'avaient pas de politique RLS dans le schéma observé pendant l'audit.
ALTER TABLE cash_sessions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cash_sessions_station_scope ON cash_sessions;
CREATE POLICY cash_sessions_station_scope ON cash_sessions
  FOR ALL TO authenticated
  USING (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  )
  WITH CHECK (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  );

ALTER TABLE wash_bays ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wash_bays_station_scope ON wash_bays;
CREATE POLICY wash_bays_station_scope ON wash_bays
  FOR ALL TO authenticated
  USING (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  )
  WITH CHECK (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  );

ALTER TABLE washers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS washers_station_scope ON washers;
CREATE POLICY washers_station_scope ON washers
  FOR ALL TO authenticated
  USING (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  )
  WITH CHECK (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  );

ALTER TABLE wash_tickets ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS wash_tickets_station_scope ON wash_tickets;
CREATE POLICY wash_tickets_station_scope ON wash_tickets
  FOR ALL TO authenticated
  USING (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  )
  WITH CHECK (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  );

ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS inventory_station_scope ON inventory_items;
CREATE POLICY inventory_station_scope ON inventory_items
  FOR ALL TO authenticated
  USING (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  )
  WITH CHECK (
    tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id())
  );

-- cash_expenses n'a pas de tenant_id direct : son périmètre suit sa session de caisse.
ALTER TABLE cash_expenses ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cash_expenses_session_scope ON cash_expenses;
CREATE POLICY cash_expenses_session_scope ON cash_expenses
  FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM cash_sessions s
      WHERE s.id = cash_expenses.session_id
        AND s.tenant_id = erp_claim_tenant_id()
        AND (erp_claim_station_id() IS NULL OR s.station_id = erp_claim_station_id())
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM cash_sessions s
      WHERE s.id = cash_expenses.session_id
        AND s.tenant_id = erp_claim_tenant_id()
        AND (erp_claim_station_id() IS NULL OR s.station_id = erp_claim_station_id())
    )
  );
