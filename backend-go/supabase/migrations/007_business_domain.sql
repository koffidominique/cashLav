-- Migration 007: Domaine métier complet (prestations, véhicules, commandes, support)

-- Catégories de véhicules
CREATE TABLE IF NOT EXISTS vehicle_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_vehicle_categories_tenant ON vehicle_categories(tenant_id);

-- Clients (fiche client entreprise)
CREATE TABLE IF NOT EXISTS customers (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT,
  address TEXT,
  vehicle_plate TEXT,
  vehicle_model TEXT,
  category TEXT,
  total_spent_fcfa BIGINT NOT NULL DEFAULT 0,
  wash_count INTEGER NOT NULL DEFAULT 0,
  last_visit_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_customers_tenant ON customers(tenant_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON customers(phone);
CREATE INDEX IF NOT EXISTS idx_customers_plate ON customers(vehicle_plate);

-- Véhicules
CREATE TABLE IF NOT EXISTS vehicles (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  customer_id UUID REFERENCES customers(id) ON DELETE SET NULL,
  license_plate TEXT NOT NULL,
  model TEXT NOT NULL,
  category_id UUID REFERENCES vehicle_categories(id),
  category_name TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_vehicles_tenant ON vehicles(tenant_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_plate ON vehicles(license_plate);
CREATE INDEX IF NOT EXISTS idx_vehicles_customer ON vehicles(customer_id);

-- Catégories de prestations
CREATE TABLE IF NOT EXISTS service_categories (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  slug TEXT NOT NULL,
  description TEXT,
  display_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (tenant_id, slug)
);
CREATE INDEX IF NOT EXISTS idx_service_categories_tenant ON service_categories(tenant_id);

-- Prestations (catalogue)
CREATE TABLE IF NOT EXISTS services (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category_id UUID REFERENCES service_categories(id),
  name TEXT NOT NULL,
  description TEXT,
  duration_minutes INTEGER NOT NULL DEFAULT 30,
  commission_rate NUMERIC(4,2) NOT NULL DEFAULT 0.30,
  shampoo_ml INTEGER NOT NULL DEFAULT 0,
  wax_ml INTEGER NOT NULL DEFAULT 0,
  rim_cleaner_ml INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_services_tenant ON services(tenant_id);
CREATE INDEX IF NOT EXISTS idx_services_category ON services(category_id);

-- Prix des prestations par catégorie de véhicule
CREATE TABLE IF NOT EXISTS service_prices (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  service_id UUID NOT NULL REFERENCES services(id) ON DELETE CASCADE,
  vehicle_category_id UUID NOT NULL REFERENCES vehicle_categories(id) ON DELETE CASCADE,
  price_fcfa BIGINT NOT NULL CHECK (price_fcfa >= 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (service_id, vehicle_category_id)
);
CREATE INDEX IF NOT EXISTS idx_service_prices_service ON service_prices(service_id);

-- Commandes de lavage (remplace/wash_tickets avec plus de structure)
CREATE TABLE IF NOT EXISTS wash_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  order_number TEXT NOT NULL,
  customer_id UUID REFERENCES customers(id),
  vehicle_id UUID REFERENCES vehicles(id),
  license_plate TEXT NOT NULL,
  vehicle_model TEXT NOT NULL,
  category TEXT NOT NULL,
  service_id UUID REFERENCES services(id),
  service_name TEXT NOT NULL,
  base_price_fcfa BIGINT NOT NULL,
  options_price_fcfa BIGINT NOT NULL DEFAULT 0,
  discount_fcfa BIGINT NOT NULL DEFAULT 0,
  total_fcfa BIGINT NOT NULL,
  cash_received_fcfa BIGINT NOT NULL DEFAULT 0,
  change_returned_fcfa BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK (status IN ('EN_ATTENTE', 'EN_LAVAGE', 'FINITION', 'PRET_A_ENCAISSER', 'PAYE_ESPECES', 'ANNULE')),
  bay_id TEXT REFERENCES wash_bays(id),
  washer_id UUID REFERENCES washers(id),
  is_loyalty_free BOOLEAN NOT NULL DEFAULT FALSE,
  washer_commission_fcfa BIGINT NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  paid_at TIMESTAMPTZ,
  UNIQUE (tenant_id, order_number)
);
CREATE INDEX IF NOT EXISTS idx_wash_orders_tenant_station ON wash_orders(tenant_id, station_id);
CREATE INDEX IF NOT EXISTS idx_wash_orders_status ON wash_orders(status);
CREATE INDEX IF NOT EXISTS idx_wash_orders_plate ON wash_orders(license_plate);

-- Articles de commande (prestations + options)
CREATE TABLE IF NOT EXISTS wash_order_items (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id UUID NOT NULL REFERENCES wash_orders(id) ON DELETE CASCADE,
  service_id UUID REFERENCES services(id),
  service_name TEXT NOT NULL,
  vehicle_category TEXT NOT NULL,
  price_fcfa BIGINT NOT NULL CHECK (price_fcfa >= 0),
  quantity INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_wash_order_items_order ON wash_order_items(order_id);

-- Affectations de laveurs
CREATE TABLE IF NOT EXISTS washer_assignments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  washer_id UUID NOT NULL REFERENCES washers(id) ON DELETE CASCADE,
  order_id UUID REFERENCES wash_orders(id) ON DELETE SET NULL,
  assigned_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_washer_assignments_station ON washer_assignments(station_id);
CREATE INDEX IF NOT EXISTS idx_washer_assignments_washer ON washer_assignments(washer_id);

-- Planning de travail (postes)
CREATE TABLE IF NOT EXISTS work_shifts (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
  washer_id UUID NOT NULL REFERENCES washers(id) ON DELETE CASCADE,
  date_iso DATE NOT NULL,
  shift_type TEXT NOT NULL CHECK (shift_type IN ('MATIN', 'APRES_MIDI', 'JOURNEE')),
  start_time TEXT NOT NULL CHECK (start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  end_time TEXT NOT NULL CHECK (end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'),
  status TEXT NOT NULL DEFAULT 'PLANIFIE' CHECK (status IN ('PLANIFIE', 'PRESENT', 'EN_RETARD', 'ABSENT', 'CONGE')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (station_id, washer_id, date_iso)
);
CREATE INDEX IF NOT EXISTS idx_work_shifts_station_date ON work_shifts(station_id, date_iso);

-- Tickets de support (clients)
CREATE TABLE IF NOT EXISTS support_tickets (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('CONNEXION', 'CAISSE', 'COMMANDES', 'STOCKS', 'PLANNING', 'ABONNEMENT', 'TECHNIQUE', 'EVOLUTION')),
  priority TEXT NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('BASSE', 'NORMALE', 'HAUTE', 'URGENTE')),
  status TEXT NOT NULL DEFAULT 'OPEN' CHECK (status IN ('OPEN', 'IN_PROGRESS', 'WAITING_CLIENT', 'RESOLVED', 'CLOSED')),
  created_by UUID NOT NULL REFERENCES auth.users(id),
  assigned_to UUID REFERENCES auth.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  resolved_at TIMESTAMPTZ,
  closed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_support_tickets_tenant ON support_tickets(tenant_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON support_tickets(status);

-- Messages de support
CREATE TABLE IF NOT EXISTS support_messages (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
  sender_id UUID NOT NULL REFERENCES auth.users(id),
  sender_role TEXT NOT NULL CHECK (sender_role IN ('OWNER', 'MANAGER', 'SUPERADMIN', 'CLIENT')),
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON support_messages(ticket_id);

-- Pièces jointes de support
CREATE TABLE IF NOT EXISTS support_attachments (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  message_id UUID NOT NULL REFERENCES support_messages(id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  file_url TEXT NOT NULL,
  file_size_bytes BIGINT NOT NULL,
  content_type TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_support_attachments_message ON support_attachments(message_id);

-- Journaux d'audit admin (SuperAdmin)
CREATE TABLE IF NOT EXISTS admin_audit_logs (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  actor_user_id UUID NOT NULL REFERENCES auth.users(id),
  actor_email TEXT NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_admin_audit_actor ON admin_audit_logs(actor_user_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC);

-- Concessions d'accès administrateur (SuperAdmin -> tenant temporaire)
CREATE TABLE IF NOT EXISTS access_grants (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  grantor_user_id UUID NOT NULL REFERENCES auth.users(id),
  grantee_user_id UUID NOT NULL REFERENCES auth.users(id),
  tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  station_id UUID REFERENCES stations(id),
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  reason TEXT NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);
CREATE INDEX IF NOT EXISTS idx_access_grants_grantee ON access_grants(grantee_user_id);
CREATE INDEX IF NOT EXISTS idx_access_grants_tenant ON access_grants(tenant_id);

-- RLS sur les nouvelles tables métier
ALTER TABLE vehicle_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE services ENABLE ROW LEVEL SECURITY;
ALTER TABLE service_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE wash_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE wash_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE washer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE work_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_attachments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vehicle_categories_tenant ON vehicle_categories;
CREATE POLICY vehicle_categories_tenant ON vehicle_categories FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS customers_tenant ON customers;
CREATE POLICY customers_tenant ON customers FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS vehicles_tenant ON vehicles;
CREATE POLICY vehicles_tenant ON vehicles FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS service_categories_tenant ON service_categories;
CREATE POLICY service_categories_tenant ON service_categories FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS services_tenant ON services;
CREATE POLICY services_tenant ON services FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS service_prices_tenant ON service_prices;
CREATE POLICY service_prices_tenant ON service_prices FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM services s WHERE s.id = service_prices.service_id AND s.tenant_id = erp_claim_tenant_id()));

DROP POLICY IF EXISTS wash_orders_tenant ON wash_orders;
CREATE POLICY wash_orders_tenant ON wash_orders FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id()));

DROP POLICY IF EXISTS wash_order_items_tenant ON wash_order_items;
CREATE POLICY wash_order_items_tenant ON wash_order_items FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM wash_orders o WHERE o.id = wash_order_items.order_id AND o.tenant_id = erp_claim_tenant_id()));

DROP POLICY IF EXISTS washer_assignments_tenant ON washer_assignments;
CREATE POLICY washer_assignments_tenant ON washer_assignments FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id()));

DROP POLICY IF EXISTS work_shifts_tenant ON work_shifts;
CREATE POLICY work_shifts_tenant ON work_shifts FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id()
    AND (erp_claim_station_id() IS NULL OR station_id = erp_claim_station_id()));

DROP POLICY IF EXISTS support_tickets_tenant ON support_tickets;
CREATE POLICY support_tickets_tenant ON support_tickets FOR ALL TO authenticated
  USING (tenant_id = erp_claim_tenant_id());

DROP POLICY IF EXISTS support_messages_tenant ON support_messages;
CREATE POLICY support_messages_tenant ON support_messages FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM support_tickets t WHERE t.id = support_messages.ticket_id AND t.tenant_id = erp_claim_tenant_id()));

DROP POLICY IF EXISTS support_attachments_tenant ON support_attachments;
CREATE POLICY support_attachments_tenant ON support_attachments FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM support_messages m JOIN support_tickets t ON t.id = m.ticket_id
    WHERE m.id = support_attachments.message_id AND t.tenant_id = erp_claim_tenant_id()));
