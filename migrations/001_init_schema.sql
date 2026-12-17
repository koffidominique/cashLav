-- Neon Postgres Schema Initialization for IvoireWash ERP
-- Generated for Neon Lakebase Postgres

-- Enable UUID extension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- ============================================================================
-- Core Tables
-- ============================================================================

-- Tenants (Companies / Car Wash Businesses)
CREATE TABLE IF NOT EXISTS tenants (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    name VARCHAR(255) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    plan_code VARCHAR(50) DEFAULT 'STARTER',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Stations (Individual wash stations under a tenant)
CREATE TABLE IF NOT EXISTS stations (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    address TEXT,
    phone VARCHAR(50),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Wash Bays (Physical washing bays at a station)
CREATE TABLE IF NOT EXISTS wash_bays (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL,
    bay_type VARCHAR(50) NOT NULL DEFAULT 'STANDARD',
    status VARCHAR(50) NOT NULL DEFAULT 'LIBRE',
    current_ticket_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Washers (Employees who perform the washing)
CREATE TABLE IF NOT EXISTS washers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    full_name VARCHAR(255) NOT NULL,
    phone VARCHAR(50),
    specialty VARCHAR(100),
    status VARCHAR(50) NOT NULL DEFAULT 'DISPONIBLE',
    daily_advances_fcfa INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Service Packages (Wash service pricing tiers)
CREATE TABLE IF NOT EXISTS service_packages (
    id VARCHAR(100) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    duration_minutes INTEGER NOT NULL DEFAULT 30,
    commission_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
    prices_fcfa JSONB NOT NULL DEFAULT '{}'::jsonb,
    shampoo_ml INTEGER DEFAULT 0,
    wax_ml INTEGER DEFAULT 0,
    rim_cleaner_ml INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Vehicle Categories
CREATE TABLE IF NOT EXISTS vehicle_categories (
    id VARCHAR(50) PRIMARY KEY,
    name VARCHAR(100) NOT NULL,
    description TEXT,
    sort_order INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Services (Additional add-on services)
CREATE TABLE IF NOT EXISTS services (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price_fcfa INTEGER NOT NULL DEFAULT 0,
    duration_minutes INTEGER DEFAULT 0,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Wash Tickets (Individual wash orders)
CREATE TABLE IF NOT EXISTS wash_tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    ticket_number VARCHAR(50) NOT NULL,
    license_plate VARCHAR(50),
    vehicle_model VARCHAR(255),
    category VARCHAR(50) NOT NULL,
    client_name VARCHAR(255),
    client_phone VARCHAR(50),
    package_id VARCHAR(100) REFERENCES service_packages(id),
    package_name VARCHAR(255),
    extra_options JSONB DEFAULT '[]'::jsonb,
    bay_id UUID REFERENCES wash_bays(id),
    washer_id UUID REFERENCES washers(id),
    status VARCHAR(50) NOT NULL DEFAULT 'EN_ATTENTE',
    base_price_fcfa INTEGER NOT NULL DEFAULT 0,
    options_price_fcfa INTEGER NOT NULL DEFAULT 0,
    discount_fcfa INTEGER NOT NULL DEFAULT 0,
    total_fcfa INTEGER NOT NULL DEFAULT 0,
    is_loyalty_free BOOLEAN NOT NULL DEFAULT false,
    cash_received_fcfa INTEGER DEFAULT 0,
    change_returned_fcfa INTEGER DEFAULT 0,
    washer_commission_fcfa INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ
);

-- Cash Register Sessions
CREATE TABLE IF NOT EXISTS cash_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    closed_at TIMESTAMPTZ,
    opening_float_fcfa INTEGER NOT NULL DEFAULT 0,
    total_cash_in_fcfa INTEGER DEFAULT 0,
    total_cash_out_fcfa INTEGER DEFAULT 0,
    expected_cash_fcfa INTEGER DEFAULT 0,
    counted_cash_fcfa INTEGER,
    variance_fcfa INTEGER,
    status VARCHAR(50) NOT NULL DEFAULT 'OUVERTE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Cash Expenses
CREATE TABLE IF NOT EXISTS cash_expenses (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    session_id UUID NOT NULL REFERENCES cash_sessions(id) ON DELETE CASCADE,
    category VARCHAR(100) NOT NULL,
    description TEXT,
    amount_fcfa INTEGER NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Inventory Items
CREATE TABLE IF NOT EXISTS inventory_items (
    id VARCHAR(100) PRIMARY KEY,
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    name VARCHAR(255) NOT NULL,
    unit VARCHAR(50) NOT NULL,
    quantity NUMERIC(10,2) NOT NULL DEFAULT 0,
    min_threshold NUMERIC(10,2) NOT NULL DEFAULT 0,
    unit_cost_fcfa INTEGER DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Customer Loyalty
CREATE TABLE IF NOT EXISTS customers_loyalty (
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    license_plate VARCHAR(50) NOT NULL,
    client_name VARCHAR(255),
    client_phone VARCHAR(50),
    vehicle_model VARCHAR(255),
    category VARCHAR(50),
    wash_count INTEGER NOT NULL DEFAULT 0,
    total_spent_fcfa INTEGER NOT NULL DEFAULT 0,
    last_visit_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    PRIMARY KEY (tenant_id, license_plate)
);

-- SMS Gateway Configurations
CREATE TABLE IF NOT EXISTS sms_gateway_configs (
    tenant_id UUID PRIMARY KEY REFERENCES tenants(id) ON DELETE CASCADE,
    enabled BOOLEAN NOT NULL DEFAULT true,
    provider VARCHAR(100) NOT NULL DEFAULT 'ORANGE_CI_SMS',
    sender_id VARCHAR(20) NOT NULL DEFAULT 'IVOIREWASH',
    template_text TEXT NOT NULL DEFAULT 'Véhicule prêt chez {station}! Ticket {ticket}: {montant} FCFA',
    cost_per_sms_fcfa INTEGER NOT NULL DEFAULT 25,
    simulate_failure_rate_percent INTEGER DEFAULT 0,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- SMS Message Logs
CREATE TABLE IF NOT EXISTS sms_message_logs (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    ticket_id UUID REFERENCES wash_tickets(id),
    ticket_number VARCHAR(50),
    license_plate VARCHAR(50),
    client_name VARCHAR(255),
    recipient_phone VARCHAR(50) NOT NULL,
    carrier_label VARCHAR(100),
    provider VARCHAR(100),
    sender_id VARCHAR(20),
    message_body TEXT,
    trigger_type VARCHAR(100),
    status VARCHAR(50) NOT NULL,
    gateway_message_id VARCHAR(255),
    delivery_receipt_code VARCHAR(100),
    latency_ms INTEGER,
    cost_fcfa INTEGER,
    error_reason TEXT,
    triggered_by VARCHAR(255),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Members (Users / Staff)
CREATE TABLE IF NOT EXISTS members (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID REFERENCES stations(id),
    email VARCHAR(255) NOT NULL,
    full_name VARCHAR(255),
    role VARCHAR(100) NOT NULL,
    phone VARCHAR(50),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    UNIQUE(tenant_id, email)
);

-- Shifts / Planning
CREATE TABLE IF NOT EXISTS shifts (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    washer_id UUID REFERENCES washers(id),
    shift_date DATE NOT NULL,
    shift_type VARCHAR(50) NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'PLANIFIE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Leaves / Absences
CREATE TABLE IF NOT EXISTS leaves (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    washer_id UUID REFERENCES washers(id),
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    reason TEXT,
    status VARCHAR(50) NOT NULL DEFAULT 'EN_ATTENTE',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Analytics Events
CREATE TABLE IF NOT EXISTS analytics_events (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID NOT NULL REFERENCES stations(id) ON DELETE CASCADE,
    event_type VARCHAR(100) NOT NULL,
    event_data JSONB DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Subscription Plans
CREATE TABLE IF NOT EXISTS subscription_plans (
    code VARCHAR(50) PRIMARY KEY,
    name VARCHAR(255) NOT NULL,
    description TEXT,
    price_fcfa INTEGER NOT NULL DEFAULT 0,
    max_stations INTEGER DEFAULT 1,
    max_tickets_per_month INTEGER,
    features JSONB DEFAULT '[]'::jsonb,
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Subscriptions
CREATE TABLE IF NOT EXISTS subscriptions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    plan_code VARCHAR(50) REFERENCES subscription_plans(code),
    status VARCHAR(50) NOT NULL DEFAULT 'ACTIVE',
    current_period_start TIMESTAMPTZ NOT NULL,
    current_period_end TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Subscription Requests
CREATE TABLE IF NOT EXISTS subscription_requests (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    request_type VARCHAR(50) NOT NULL,
    requested_plan_code VARCHAR(50),
    status VARCHAR(50) NOT NULL DEFAULT 'PENDING',
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Support Tickets
CREATE TABLE IF NOT EXISTS support_tickets (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    station_id UUID REFERENCES stations(id),
    subject VARCHAR(255) NOT NULL,
    description TEXT NOT NULL,
    status VARCHAR(50) NOT NULL DEFAULT 'OPEN',
    priority VARCHAR(50) NOT NULL DEFAULT 'MEDIUM',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Support Ticket Messages
CREATE TABLE IF NOT EXISTS support_ticket_messages (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    ticket_id UUID NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    sender_email VARCHAR(255) NOT NULL,
    message TEXT NOT NULL,
    is_internal BOOLEAN NOT NULL DEFAULT false,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- Indexes for Performance
-- ============================================================================

CREATE INDEX idx_wash_tickets_tenant_station ON wash_tickets(tenant_id, station_id);
CREATE INDEX idx_wash_tickets_status ON wash_tickets(status);
CREATE INDEX idx_wash_tickets_created ON wash_tickets(created_at DESC);

CREATE INDEX idx_sms_logs_tenant_station ON sms_message_logs(tenant_id, station_id);
CREATE INDEX idx_sms_logs_created ON sms_message_logs(created_at DESC);

CREATE INDEX idx_cash_sessions_tenant_station ON cash_sessions(tenant_id, station_id);
CREATE INDEX idx_cash_sessions_status ON cash_sessions(status);

CREATE INDEX idx_analytics_events_tenant_station ON analytics_events(tenant_id, station_id);
CREATE INDEX idx_analytics_events_created ON analytics_events(created_at DESC);

CREATE INDEX idx_members_tenant ON members(tenant_id);
CREATE INDEX idx_washers_tenant_station ON washers(tenant_id, station_id);
CREATE INDEX idx_stations_tenant ON stations(tenant_id);
CREATE INDEX idx_wash_bays_tenant_station ON wash_bays(tenant_id, station_id);
CREATE INDEX idx_inventory_tenant_station ON inventory_items(tenant_id, station_id);

-- ============================================================================
-- Initial Seed Data
-- ============================================================================

-- Insert default vehicle categories
INSERT INTO vehicle_categories (id, name, description, sort_order) VALUES
('BERLINE', 'Berline', 'Voiture berline classique', 1),
('SUV_4X4', 'SUV / 4x4', 'Véhicule tout terrain', 2),
('PICKUP', 'Pickup', 'Camionnette / Pickup', 3),
('MOTO', 'Moto', 'Deux roues', 4),
('MINICAR', 'Minicar', 'Petit véhicule utilitaire', 5)
ON CONFLICT (id) DO NOTHING;

-- Insert default service packages
INSERT INTO service_packages (id, name, description, duration_minutes, commission_rate, prices_fcfa, shampoo_ml, wax_ml, rim_cleaner_ml) VALUES
('BASIC', 'Basique', 'Lavage extérieur simple', 20, 30.0, '{"BERLINE": 5000, "SUV_4X4": 7000, "PICKUP": 8000, "MOTO": 1500, "MINICAR": 6000}'::jsonb, 50, 0, 0),
('STANDARD', 'Standard', 'Lavage complet extérieur + intérieur', 40, 35.0, '{"BERLINE": 8000, "SUV_4X4": 10000, "PICKUP": 12000, "MOTO": 2000, "MINICAR": 9000}'::jsonb, 80, 20, 10),
('PREMIUM', 'Premium', 'Lavage complet + lustrage + traitement', 60, 40.0, '{"BERLINE": 15000, "SUV_4X4": 20000, "PICKUP": 25000, "MOTO": 3500, "MINICAR": 18000}'::jsonb, 120, 50, 30)
ON CONFLICT (id) DO NOTHING;

-- Insert default subscription plans
INSERT INTO subscription_plans (code, name, description, price_fcfa, max_stations, max_tickets_per_month, features, is_active) VALUES
('STARTER', 'Starter', 'Pour petit lave-auto', 15000, 1, 1000, '["SMS Gateway", "Rapports basiques"]'::jsonb, true),
('PRO', 'Pro', 'Pour entreprise moyenne', 35000, 3, 5000, '["SMS Gateway", "Rapports avancés", "Planning", "Inventaire"]'::jsonb, true),
('ENTERPRISE', 'Enterprise', 'Pour grand réseau', 80000, 10, NULL, '["Tout inclus", "Support dédié", "API Access"]'::jsonb, true)
ON CONFLICT (code) DO NOTHING;

-- ============================================================================
-- RLS (Row Level Security) Policies
-- ============================================================================

-- Enable RLS on all tenant-scoped tables
ALTER TABLE tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE wash_bays ENABLE ROW LEVEL SECURITY;
ALTER TABLE washers ENABLE ROW LEVEL SECURITY;
ALTER TABLE wash_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE cash_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE customers_loyalty ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_gateway_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE sms_message_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE members ENABLE ROW LEVEL SECURITY;
ALTER TABLE shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE leaves ENABLE ROW LEVEL SECURITY;
ALTER TABLE analytics_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE subscription_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE support_tickets ENABLE ROW LEVEL SECURITY;

-- Create RLS policy function
CREATE OR REPLACE FUNCTION auth.tenant_id() RETURNS uuid AS $$
BEGIN
    RETURN current_setting('app.tenant_id', true)::uuid;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION auth.station_id() RETURNS uuid AS $$
BEGIN
    RETURN current_setting('app.station_id', true)::uuid;
EXCEPTION WHEN OTHERS THEN
    RETURN NULL;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;