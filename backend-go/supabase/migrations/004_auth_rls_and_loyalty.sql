-- Isolation Auth des entreprises et fidélité multi-tenant.
ALTER TABLE customers_loyalty ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid='customers_loyalty'::regclass AND contype='p' AND conname='customers_loyalty_pkey') THEN
    IF (SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conrelid='customers_loyalty'::regclass AND contype='p' AND conname='customers_loyalty_pkey') = 'PRIMARY KEY (license_plate)' THEN
      ALTER TABLE customers_loyalty DROP CONSTRAINT customers_loyalty_pkey;
      ALTER TABLE customers_loyalty ADD PRIMARY KEY (tenant_id,license_plate);
    END IF;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS idx_customers_tenant ON customers_loyalty(tenant_id);
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_self_read ON tenants;
CREATE POLICY tenant_self_read ON tenants FOR SELECT TO authenticated USING (id=erp_claim_tenant_id());
DROP POLICY IF EXISTS tenant_isolation_stations ON stations;
CREATE POLICY tenant_isolation_stations ON stations USING (tenant_id=erp_claim_tenant_id() OR tenant_id=NULLIF(current_setting('app.tenant_id',true),'')::uuid);
ALTER TABLE customers_loyalty ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS loyalty_tenant ON customers_loyalty;
CREATE POLICY loyalty_tenant ON customers_loyalty FOR SELECT TO authenticated USING (tenant_id=erp_claim_tenant_id());
