-- Legacy 001 uses globally keyed packages; ticket writes must be tenant scoped.
-- Existing package rows intentionally remain unassigned until reviewed and migrated.
ALTER TABLE service_packages ADD COLUMN IF NOT EXISTS tenant_id UUID REFERENCES tenants(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_service_packages_tenant ON service_packages (tenant_id);
