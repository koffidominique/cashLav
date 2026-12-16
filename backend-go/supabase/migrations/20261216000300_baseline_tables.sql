-- ============================================================================
-- Baseline — tables, contraintes, index et triggers
-- Extrait de la base Supabase "erpLav" (projet slnebsvuynumpeflnlkd)
-- le 2026-12-16. Ne pas modifier à la main : régénérer depuis la base.
-- 52 tables, 248 contraintes (dont 116 clés étrangères), 130 index
-- (dont 58 non adossés à une contrainte), 2 triggers de table.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Tables (clés primaires, uniques et CHECK en ligne)
-- ----------------------------------------------------------------------------

CREATE TABLE IF NOT EXISTS public.access_grants (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    grantor_user_id uuid NOT NULL,
    grantee_user_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid,
    granted_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone NOT NULL,
    revoked_at timestamp with time zone,
    reason text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    CONSTRAINT access_grants_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.admin_audit_logs (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    actor_user_id uuid NOT NULL,
    actor_email text NOT NULL,
    action text NOT NULL,
    target_type text NOT NULL,
    target_id text,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    ip_address text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT admin_audit_logs_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid,
    station_id uuid,
    actor_email text NOT NULL,
    actor_role text NOT NULL,
    action text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT audit_logs_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.cash_expenses (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    session_id uuid NOT NULL,
    category text NOT NULL,
    description text NOT NULL,
    amount_fcfa integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cash_expenses_pkey PRIMARY KEY (id),
    CONSTRAINT cash_expenses_amount_fcfa_check CHECK ((amount_fcfa > 0))
);

CREATE TABLE IF NOT EXISTS public.cash_ledger_entries (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    session_id uuid NOT NULL,
    ticket_id uuid,
    entry_type text NOT NULL,
    direction text NOT NULL,
    amount_fcfa bigint NOT NULL,
    cash_received_fcfa bigint DEFAULT 0 NOT NULL,
    change_returned_fcfa bigint DEFAULT 0 NOT NULL,
    reason text NOT NULL,
    parent_entry_id uuid,
    idempotency_key text NOT NULL,
    operator_name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cash_ledger_entries_pkey PRIMARY KEY (id),
    CONSTRAINT cash_ledger_entries_tenant_id_idempotency_key_key UNIQUE (tenant_id, idempotency_key),
    CONSTRAINT cash_ledger_entries_amount_fcfa_check CHECK ((amount_fcfa > 0)),
    CONSTRAINT cash_ledger_entries_direction_check CHECK ((direction = ANY (ARRAY['IN'::text, 'OUT'::text]))),
    CONSTRAINT cash_ledger_entries_entry_type_check CHECK ((entry_type = ANY (ARRAY['OPENING_FLOAT'::text, 'PAYMENT_IN'::text, 'EXPENSE_OUT'::text, 'REFUND_OUT'::text, 'COMPENSATION_ADJUSTMENT'::text])))
);

CREATE TABLE IF NOT EXISTS public.cash_refunds (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    session_id uuid NOT NULL,
    parent_entry_id uuid NOT NULL,
    amount_fcfa bigint NOT NULL,
    reason text NOT NULL,
    recorded_by uuid NOT NULL,
    recorded_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT cash_refunds_pkey PRIMARY KEY (id),
    CONSTRAINT cash_refunds_amount_fcfa_check CHECK ((amount_fcfa > 0))
);

CREATE TABLE IF NOT EXISTS public.cash_sessions (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    opened_at timestamp with time zone DEFAULT now() NOT NULL,
    closed_at timestamp with time zone,
    opening_float_fcfa integer NOT NULL,
    total_cash_in_fcfa integer DEFAULT 0 NOT NULL,
    total_cash_out_fcfa integer DEFAULT 0 NOT NULL,
    expected_cash_fcfa integer NOT NULL,
    counted_cash_fcfa integer,
    variance_fcfa integer,
    status text DEFAULT 'OUVERTE'::text NOT NULL,
    tenant_id uuid,
    station_id uuid,
    CONSTRAINT cash_sessions_pkey PRIMARY KEY (id),
    CONSTRAINT cash_sessions_status_check CHECK ((status = ANY (ARRAY['OUVERTE'::text, 'CLOTUREE'::text])))
);

CREATE TABLE IF NOT EXISTS public.customers (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    phone text NOT NULL,
    email text,
    address text,
    vehicle_plate text,
    vehicle_model text,
    category text,
    total_spent_fcfa bigint DEFAULT 0 NOT NULL,
    wash_count integer DEFAULT 0 NOT NULL,
    last_visit_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT customers_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.customers_loyalty (
    license_plate text NOT NULL,
    client_name text NOT NULL,
    client_phone text NOT NULL,
    vehicle_model text NOT NULL,
    category text NOT NULL,
    wash_count integer DEFAULT 0 NOT NULL,
    total_spent_fcfa integer DEFAULT 0 NOT NULL,
    last_visit_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id uuid NOT NULL,
    CONSTRAINT customers_loyalty_pkey PRIMARY KEY (tenant_id, license_plate)
);

CREATE TABLE IF NOT EXISTS public.erp_memberships (
    user_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid,
    role text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    station_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    CONSTRAINT erp_memberships_pkey PRIMARY KEY (user_id, tenant_id),
    CONSTRAINT erp_memberships_role_check CHECK ((role = ANY (ARRAY['SUPERADMIN'::text, 'OWNER'::text, 'MANAGER'::text, 'TENANT_ADMIN'::text, 'STATION_MANAGER'::text, 'CASHIER'::text])))
);

CREATE TABLE IF NOT EXISTS public.idempotency_records (
    tenant_id uuid NOT NULL,
    idempotency_key text NOT NULL,
    endpoint text NOT NULL,
    response_json jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT idempotency_records_pkey PRIMARY KEY (tenant_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.inventory_consumptions (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    order_id uuid NOT NULL,
    inventory_item_id text NOT NULL,
    quantity_deducted numeric(10,2) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT inventory_consumptions_pkey PRIMARY KEY (id),
    CONSTRAINT inventory_consumptions_order_id_inventory_item_id_key UNIQUE (order_id, inventory_item_id),
    CONSTRAINT inventory_consumptions_quantity_deducted_check CHECK ((quantity_deducted >= (0)::numeric))
);

CREATE TABLE IF NOT EXISTS public.inventory_items (
    id text NOT NULL,
    name text NOT NULL,
    unit text NOT NULL,
    quantity numeric(10,2) DEFAULT 0 NOT NULL,
    min_threshold numeric(10,2) DEFAULT 0 NOT NULL,
    unit_cost_fcfa integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id uuid,
    station_id uuid,
    CONSTRAINT inventory_items_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.permission_audit_logs (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    actor_user_id uuid NOT NULL,
    target_user_id uuid NOT NULL,
    permission_slug text NOT NULL,
    previous_allowed boolean,
    new_allowed boolean NOT NULL,
    reason text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT permission_audit_logs_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.permissions (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    slug text NOT NULL,
    name text NOT NULL,
    description text,
    category text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT permissions_pkey PRIMARY KEY (id),
    CONSTRAINT permissions_slug_key UNIQUE (slug)
);

CREATE TABLE IF NOT EXISTS public.plan_entitlements (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    plan_code text NOT NULL,
    feature_key text NOT NULL,
    feature_value jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plan_entitlements_pkey PRIMARY KEY (id),
    CONSTRAINT plan_entitlements_plan_code_feature_key_key UNIQUE (plan_code, feature_key)
);

CREATE TABLE IF NOT EXISTS public.plan_versions (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    plan_code text NOT NULL,
    monthly_price_fcfa bigint NOT NULL,
    entitlements jsonb NOT NULL,
    effective_from timestamp with time zone DEFAULT now() NOT NULL,
    effective_to timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT plan_versions_pkey PRIMARY KEY (id),
    CONSTRAINT plan_versions_monthly_price_fcfa_check CHECK ((monthly_price_fcfa >= 0))
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    role_id uuid NOT NULL,
    permission_id uuid NOT NULL,
    granted_by uuid,
    granted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT role_permissions_pkey PRIMARY KEY (id),
    CONSTRAINT role_permissions_role_id_permission_id_key UNIQUE (role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.roles (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    is_system boolean DEFAULT false NOT NULL,
    description text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT roles_pkey PRIMARY KEY (id),
    CONSTRAINT roles_tenant_id_slug_key UNIQUE (tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS public.service_categories (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    display_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT service_categories_pkey PRIMARY KEY (id),
    CONSTRAINT service_categories_tenant_id_slug_key UNIQUE (tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS public.service_packages (
    id text NOT NULL,
    name text NOT NULL,
    description text NOT NULL,
    duration_minutes integer NOT NULL,
    commission_rate numeric(4,2) DEFAULT 0.30 NOT NULL,
    prices_fcfa jsonb NOT NULL,
    shampoo_ml integer DEFAULT 0 NOT NULL,
    wax_ml integer DEFAULT 0 NOT NULL,
    rim_cleaner_ml integer DEFAULT 0 NOT NULL,
    CONSTRAINT service_packages_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.service_prices (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    service_id uuid NOT NULL,
    vehicle_category_id uuid NOT NULL,
    price_fcfa bigint NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT service_prices_pkey PRIMARY KEY (id),
    CONSTRAINT service_prices_service_id_vehicle_category_id_key UNIQUE (service_id, vehicle_category_id),
    CONSTRAINT service_prices_price_fcfa_check CHECK ((price_fcfa >= 0))
);

CREATE TABLE IF NOT EXISTS public.services (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    category_id uuid,
    name text NOT NULL,
    description text,
    duration_minutes integer DEFAULT 30 NOT NULL,
    commission_rate numeric(4,2) DEFAULT 0.30 NOT NULL,
    shampoo_ml integer DEFAULT 0 NOT NULL,
    wax_ml integer DEFAULT 0 NOT NULL,
    rim_cleaner_ml integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    display_order integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT services_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.sms_gateway_configs (
    tenant_id uuid NOT NULL,
    enabled boolean DEFAULT true NOT NULL,
    provider text DEFAULT 'ORANGE_CI_SMS'::text NOT NULL,
    sender_id text DEFAULT 'IVOIREWASH'::text NOT NULL,
    template_text text DEFAULT 'Bonjour {client}, votre véhicule {modele} ({plaque}) est prêt à la station {station}. Ticket {ticket} · Total : {montant}. Merci de votre confiance !'::text NOT NULL,
    cost_per_sms_fcfa integer DEFAULT 25 NOT NULL,
    simulate_failure_rate_percent integer DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sms_gateway_configs_pkey PRIMARY KEY (tenant_id),
    CONSTRAINT sms_gateway_configs_cost_per_sms_fcfa_check CHECK ((cost_per_sms_fcfa >= 0)),
    CONSTRAINT sms_gateway_configs_provider_check CHECK ((provider = ANY (ARRAY['ORANGE_CI_SMS'::text, 'MTN_CI_SMS'::text, 'MOOV_CI_SMS'::text, 'LAFRICAINEMOBILE_CI'::text]))),
    CONSTRAINT sms_gateway_configs_sender_id_check CHECK ((sender_id ~ '^[A-Za-z0-9_-]{1,11}$'::text)),
    CONSTRAINT sms_gateway_configs_simulate_failure_rate_percent_check CHECK (((simulate_failure_rate_percent >= 0) AND (simulate_failure_rate_percent <= 100)))
);

CREATE TABLE IF NOT EXISTS public.sms_message_logs (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    ticket_id uuid,
    ticket_number text,
    license_plate text,
    client_name text NOT NULL,
    recipient_phone text NOT NULL,
    carrier_label text NOT NULL,
    provider text NOT NULL,
    sender_id text NOT NULL,
    message_body text NOT NULL,
    trigger_type text NOT NULL,
    status text NOT NULL,
    gateway_message_id text NOT NULL,
    delivery_receipt_code text NOT NULL,
    latency_ms integer NOT NULL,
    cost_fcfa integer NOT NULL,
    error_reason text,
    triggered_by text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sms_message_logs_pkey PRIMARY KEY (id),
    CONSTRAINT sms_message_logs_check CHECK (((status <> 'FAILED'::text) OR (cost_fcfa = 0))),
    CONSTRAINT sms_message_logs_cost_fcfa_check CHECK ((cost_fcfa >= 0)),
    CONSTRAINT sms_message_logs_latency_ms_check CHECK ((latency_ms >= 0)),
    CONSTRAINT sms_message_logs_provider_check CHECK ((provider = ANY (ARRAY['ORANGE_CI_SMS'::text, 'MTN_CI_SMS'::text, 'MOOV_CI_SMS'::text, 'LAFRICAINEMOBILE_CI'::text]))),
    CONSTRAINT sms_message_logs_status_check CHECK ((status = ANY (ARRAY['DELIVERED'::text, 'FAILED'::text]))),
    CONSTRAINT sms_message_logs_trigger_type_check CHECK ((trigger_type = ANY (ARRAY['AUTO_VEHICLE_READY'::text, 'MANUAL_RESEND'::text, 'GATEWAY_TEST'::text])))
);

CREATE TABLE IF NOT EXISTS public.staff_leave_requests (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    washer_id uuid NOT NULL,
    leave_type text NOT NULL,
    start_date_iso date NOT NULL,
    end_date_iso date NOT NULL,
    reason text NOT NULL,
    status text DEFAULT 'EN_ATTENTE'::text NOT NULL,
    reviewed_by text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT staff_leave_requests_pkey PRIMARY KEY (id),
    CONSTRAINT staff_leave_requests_check CHECK ((end_date_iso >= start_date_iso)),
    CONSTRAINT staff_leave_requests_check1 CHECK (((end_date_iso - start_date_iso) < 366)),
    CONSTRAINT staff_leave_requests_leave_type_check CHECK ((leave_type = ANY (ARRAY['CONGE_ANNUEL'::text, 'PERMISSION_EXCEPTIONNELLE'::text, 'MALADIE'::text, 'REPOS_COMPENSATEUR'::text]))),
    CONSTRAINT staff_leave_requests_reason_check CHECK ((length(TRIM(BOTH FROM reason)) > 0)),
    CONSTRAINT staff_leave_requests_status_check CHECK ((status = ANY (ARRAY['EN_ATTENTE'::text, 'APPROUVE'::text, 'REFUSE'::text])))
);

CREATE TABLE IF NOT EXISTS public.station_memberships (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    station_id uuid NOT NULL,
    role text DEFAULT 'MEMBER'::text NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT station_memberships_pkey PRIMARY KEY (id),
    CONSTRAINT station_memberships_user_id_station_id_key UNIQUE (user_id, station_id)
);

CREATE TABLE IF NOT EXISTS public.station_settings (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    station_id uuid NOT NULL,
    receipt_footer text,
    default_opening_float_fcfa integer DEFAULT 0 NOT NULL,
    phone text,
    currency text DEFAULT 'XOF'::text NOT NULL,
    tax_rate_percent numeric(5,2) DEFAULT 0 NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT station_settings_pkey PRIMARY KEY (id),
    CONSTRAINT station_settings_station_id_key UNIQUE (station_id)
);

CREATE TABLE IF NOT EXISTS public.stations (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    code text NOT NULL,
    name text NOT NULL,
    commune text NOT NULL,
    address text DEFAULT ''::text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT stations_pkey PRIMARY KEY (id),
    CONSTRAINT stations_tenant_id_code_key UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS public.subscription_events (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    subscription_id uuid,
    tenant_id uuid NOT NULL,
    event_type text NOT NULL,
    previous_plan_code text,
    new_plan_code text,
    amount_fcfa bigint,
    actor_user_id uuid,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscription_events_pkey PRIMARY KEY (id),
    CONSTRAINT subscription_events_event_type_check CHECK ((event_type = ANY (ARRAY['REQUESTED'::text, 'APPROVED'::text, 'REJECTED'::text, 'ACTIVATED'::text, 'RENEWED'::text, 'UPGRADED'::text, 'DOWNGRADED'::text, 'SUSPENDED'::text, 'REACTIVATED'::text, 'EXPIRED'::text, 'CANCELLED'::text])))
);

CREATE TABLE IF NOT EXISTS public.subscription_payments (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    plan_code text NOT NULL,
    amount_fcfa bigint NOT NULL,
    period_label text NOT NULL,
    reference text NOT NULL,
    recorded_by text NOT NULL,
    paid_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscription_payments_pkey PRIMARY KEY (id),
    CONSTRAINT subscription_payments_amount_fcfa_check CHECK ((amount_fcfa >= 0))
);

CREATE TABLE IF NOT EXISTS public.subscription_plans (
    code text NOT NULL,
    name text NOT NULL,
    monthly_price_fcfa bigint NOT NULL,
    entitlements jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    CONSTRAINT subscription_plans_pkey PRIMARY KEY (code),
    CONSTRAINT subscription_plans_monthly_price_fcfa_check CHECK ((monthly_price_fcfa >= 0))
);

CREATE TABLE IF NOT EXISTS public.subscription_requests (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    plan_code text NOT NULL,
    amount_fcfa bigint NOT NULL,
    period_label text NOT NULL,
    reference text NOT NULL,
    status text DEFAULT 'PENDING_REVIEW'::text NOT NULL,
    requested_by uuid NOT NULL,
    reviewed_by uuid,
    reviewed_at timestamp with time zone,
    rejection_reason text,
    activation_notes text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscription_requests_pkey PRIMARY KEY (id),
    CONSTRAINT subscription_requests_amount_fcfa_check CHECK ((amount_fcfa >= 0)),
    CONSTRAINT subscription_requests_status_check CHECK ((status = ANY (ARRAY['DRAFT'::text, 'PENDING_REVIEW'::text, 'APPROVED'::text, 'ACTIVE'::text, 'EXPIRING_SOON'::text, 'EXPIRED'::text, 'SUSPENDED'::text, 'REJECTED'::text, 'CANCELLED'::text])))
);

CREATE TABLE IF NOT EXISTS public.subscriptions (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    plan_code text NOT NULL,
    status text NOT NULL,
    starts_at timestamp with time zone NOT NULL,
    ends_at timestamp with time zone NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT subscriptions_pkey PRIMARY KEY (id),
    CONSTRAINT subscriptions_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'EXPIRED'::text, 'SUSPENDED'::text])))
);

CREATE TABLE IF NOT EXISTS public.support_attachments (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    message_id uuid NOT NULL,
    file_name text NOT NULL,
    file_url text NOT NULL,
    file_size_bytes bigint NOT NULL,
    content_type text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT support_attachments_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.support_messages (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    ticket_id uuid NOT NULL,
    sender_id uuid NOT NULL,
    sender_role text NOT NULL,
    message text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT support_messages_pkey PRIMARY KEY (id),
    CONSTRAINT support_messages_sender_role_check CHECK ((sender_role = ANY (ARRAY['OWNER'::text, 'MANAGER'::text, 'SUPERADMIN'::text, 'CLIENT'::text])))
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    subject text NOT NULL,
    description text NOT NULL,
    category text NOT NULL,
    priority text DEFAULT 'NORMALE'::text NOT NULL,
    status text DEFAULT 'OPEN'::text NOT NULL,
    created_by uuid NOT NULL,
    assigned_to uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    resolved_at timestamp with time zone,
    closed_at timestamp with time zone,
    CONSTRAINT support_tickets_pkey PRIMARY KEY (id),
    CONSTRAINT support_tickets_category_check CHECK ((category = ANY (ARRAY['CONNEXION'::text, 'CAISSE'::text, 'COMMANDES'::text, 'STOCKS'::text, 'PLANNING'::text, 'ABONNEMENT'::text, 'TECHNIQUE'::text, 'EVOLUTION'::text]))),
    CONSTRAINT support_tickets_priority_check CHECK ((priority = ANY (ARRAY['BASSE'::text, 'NORMALE'::text, 'HAUTE'::text, 'URGENTE'::text]))),
    CONSTRAINT support_tickets_status_check CHECK ((status = ANY (ARRAY['OPEN'::text, 'IN_PROGRESS'::text, 'WAITING_CLIENT'::text, 'RESOLVED'::text, 'CLOSED'::text])))
);

CREATE TABLE IF NOT EXISTS public.tenant_members (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    role text NOT NULL,
    invited_by uuid,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tenant_members_pkey PRIMARY KEY (id),
    CONSTRAINT tenant_members_user_id_tenant_id_key UNIQUE (user_id, tenant_id),
    CONSTRAINT tenant_members_role_check CHECK ((role = ANY (ARRAY['OWNER'::text, 'MANAGER'::text]))),
    CONSTRAINT tenant_members_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'INVITED'::text, 'SUSPENDED'::text])))
);

CREATE TABLE IF NOT EXISTS public.tenant_service_package_settings (
    tenant_id uuid NOT NULL,
    package_id text NOT NULL,
    duration_minutes integer NOT NULL,
    commission_rate numeric(4,2) NOT NULL,
    prices_fcfa jsonb NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tenant_service_package_settings_pkey PRIMARY KEY (tenant_id, package_id),
    CONSTRAINT tenant_service_package_settings_commission_rate_check CHECK (((commission_rate >= (0)::numeric) AND (commission_rate <= 0.80))),
    CONSTRAINT tenant_service_package_settings_duration_minutes_check CHECK (((duration_minutes >= 5) AND (duration_minutes <= 240))),
    CONSTRAINT tenant_service_package_settings_prices_fcfa_check CHECK ((jsonb_typeof(prices_fcfa) = 'object'::text))
);

CREATE TABLE IF NOT EXISTS public.tenants (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    plan_code text NOT NULL,
    status text DEFAULT 'ACTIVE'::text NOT NULL,
    owner_email text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT tenants_pkey PRIMARY KEY (id),
    CONSTRAINT tenants_slug_key UNIQUE (slug),
    CONSTRAINT tenants_status_check CHECK ((status = ANY (ARRAY['ACTIVE'::text, 'SUSPENDED'::text, 'TRIAL'::text])))
);

CREATE TABLE IF NOT EXISTS public.user_permission_overrides (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    user_id uuid NOT NULL,
    tenant_id uuid NOT NULL,
    permission_id uuid NOT NULL,
    allowed boolean DEFAULT true NOT NULL,
    granted_by uuid NOT NULL,
    granted_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_permission_overrides_pkey PRIMARY KEY (id),
    CONSTRAINT user_permission_overrides_user_id_tenant_id_permission_id_key UNIQUE (user_id, tenant_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.user_profiles (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    auth_user_id uuid NOT NULL,
    email text NOT NULL,
    full_name text,
    phone text,
    avatar_url text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_profiles_pkey PRIMARY KEY (id),
    CONSTRAINT user_profiles_auth_user_id_key UNIQUE (auth_user_id)
);

CREATE TABLE IF NOT EXISTS public.vehicle_categories (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    name text NOT NULL,
    slug text NOT NULL,
    description text,
    display_order integer DEFAULT 0 NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vehicle_categories_pkey PRIMARY KEY (id),
    CONSTRAINT vehicle_categories_tenant_id_slug_key UNIQUE (tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS public.vehicles (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    customer_id uuid,
    license_plate text NOT NULL,
    model text NOT NULL,
    category_id uuid,
    category_name text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT vehicles_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.wash_bays (
    id text NOT NULL,
    name text NOT NULL,
    bay_type text NOT NULL,
    status text DEFAULT 'LIBRE'::text NOT NULL,
    current_ticket_id uuid,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id uuid,
    station_id uuid,
    CONSTRAINT wash_bays_pkey PRIMARY KEY (id),
    CONSTRAINT wash_bays_status_check CHECK ((status = ANY (ARRAY['LIBRE'::text, 'OCCUPEE'::text, 'MAINTENANCE'::text])))
);

CREATE TABLE IF NOT EXISTS public.wash_order_items (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    order_id uuid NOT NULL,
    service_id uuid,
    service_name text NOT NULL,
    vehicle_category text NOT NULL,
    price_fcfa bigint NOT NULL,
    quantity integer DEFAULT 1 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT wash_order_items_pkey PRIMARY KEY (id),
    CONSTRAINT wash_order_items_price_fcfa_check CHECK ((price_fcfa >= 0)),
    CONSTRAINT wash_order_items_quantity_check CHECK ((quantity > 0))
);

CREATE TABLE IF NOT EXISTS public.wash_orders (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    order_number text NOT NULL,
    customer_id uuid,
    vehicle_id uuid,
    license_plate text NOT NULL,
    vehicle_model text NOT NULL,
    category text NOT NULL,
    service_id uuid,
    service_name text NOT NULL,
    base_price_fcfa bigint NOT NULL,
    options_price_fcfa bigint DEFAULT 0 NOT NULL,
    discount_fcfa bigint DEFAULT 0 NOT NULL,
    total_fcfa bigint NOT NULL,
    cash_received_fcfa bigint DEFAULT 0 NOT NULL,
    change_returned_fcfa bigint DEFAULT 0 NOT NULL,
    status text NOT NULL,
    bay_id text,
    washer_id uuid,
    is_loyalty_free boolean DEFAULT false NOT NULL,
    washer_commission_fcfa bigint DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    paid_at timestamp with time zone,
    CONSTRAINT wash_orders_pkey PRIMARY KEY (id),
    CONSTRAINT wash_orders_tenant_id_order_number_key UNIQUE (tenant_id, order_number),
    CONSTRAINT wash_orders_status_check CHECK ((status = ANY (ARRAY['EN_ATTENTE'::text, 'EN_LAVAGE'::text, 'FINITION'::text, 'PRET_A_ENCAISSER'::text, 'PAYE_ESPECES'::text, 'ANNULE'::text])))
);

CREATE TABLE IF NOT EXISTS public.wash_tickets (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    ticket_number text NOT NULL,
    license_plate text NOT NULL,
    vehicle_model text NOT NULL,
    category text NOT NULL,
    client_name text NOT NULL,
    client_phone text NOT NULL,
    package_id text NOT NULL,
    package_name text NOT NULL,
    extra_options jsonb DEFAULT '[]'::jsonb NOT NULL,
    bay_id text,
    washer_id uuid,
    status text NOT NULL,
    base_price_fcfa integer NOT NULL,
    options_price_fcfa integer DEFAULT 0 NOT NULL,
    discount_fcfa integer DEFAULT 0 NOT NULL,
    total_fcfa integer NOT NULL,
    is_loyalty_free boolean DEFAULT false NOT NULL,
    cash_received_fcfa integer DEFAULT 0 NOT NULL,
    change_returned_fcfa integer DEFAULT 0 NOT NULL,
    washer_commission_fcfa integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    started_at timestamp with time zone,
    paid_at timestamp with time zone,
    tenant_id uuid,
    station_id uuid,
    CONSTRAINT wash_tickets_pkey PRIMARY KEY (id),
    CONSTRAINT wash_tickets_ticket_number_key UNIQUE (ticket_number),
    CONSTRAINT wash_tickets_status_check CHECK ((status = ANY (ARRAY['EN_ATTENTE'::text, 'EN_LAVAGE'::text, 'FINITION'::text, 'PRET_A_ENCAISSER'::text, 'PAYE_ESPECES'::text, 'ANNULE'::text])))
);

CREATE TABLE IF NOT EXISTS public.washer_assignments (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    washer_id uuid NOT NULL,
    order_id uuid,
    assigned_at timestamp with time zone DEFAULT now() NOT NULL,
    completed_at timestamp with time zone,
    CONSTRAINT washer_assignments_pkey PRIMARY KEY (id)
);

CREATE TABLE IF NOT EXISTS public.washers (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    full_name text NOT NULL,
    phone text NOT NULL,
    specialty text NOT NULL,
    status text DEFAULT 'DISPONIBLE'::text NOT NULL,
    daily_advances_fcfa integer DEFAULT 0 NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    tenant_id uuid,
    station_id uuid,
    team_role text DEFAULT 'LAVEUR'::text NOT NULL,
    rotation_group text DEFAULT 'EQUIPE_A'::text NOT NULL,
    CONSTRAINT washers_pkey PRIMARY KEY (id),
    CONSTRAINT washers_rotation_group_check CHECK ((rotation_group = ANY (ARRAY['EQUIPE_A'::text, 'EQUIPE_B'::text, 'POLYVALENT'::text]))),
    CONSTRAINT washers_status_check CHECK ((status = ANY (ARRAY['DISPONIBLE'::text, 'EN_POSTE'::text, 'REPOS'::text]))),
    CONSTRAINT washers_team_role_check CHECK ((team_role = ANY (ARRAY['LAVEUR'::text, 'CHEF_EQUIPE'::text])))
);

CREATE TABLE IF NOT EXISTS public.weekly_shift_assignments (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    washer_id uuid NOT NULL,
    week_start_iso date NOT NULL,
    day_index smallint NOT NULL,
    date_iso date NOT NULL,
    shift_type text NOT NULL,
    attendance text NOT NULL,
    start_time text NOT NULL,
    end_time text NOT NULL,
    check_in_time text,
    note text,
    updated_by text NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT weekly_shift_assignments_pkey PRIMARY KEY (id),
    CONSTRAINT weekly_shift_assignments_tenant_id_station_id_washer_id_dat_key UNIQUE (tenant_id, station_id, washer_id, date_iso),
    CONSTRAINT weekly_shift_assignments_attendance_check CHECK ((attendance = ANY (ARRAY['PLANIFIE'::text, 'PRESENT'::text, 'EN_RETARD'::text, 'ABSENT'::text, 'CONGE'::text]))),
    CONSTRAINT weekly_shift_assignments_check CHECK (((EXTRACT(isodow FROM week_start_iso) = (1)::numeric) AND (date_iso = (week_start_iso + (day_index)::integer)))),
    CONSTRAINT weekly_shift_assignments_check_in_time_check CHECK ((check_in_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text)),
    CONSTRAINT weekly_shift_assignments_day_index_check CHECK (((day_index >= 0) AND (day_index <= 6))),
    CONSTRAINT weekly_shift_assignments_end_time_check CHECK ((end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text)),
    CONSTRAINT weekly_shift_assignments_shift_type_check CHECK ((shift_type = ANY (ARRAY['MATIN'::text, 'APRES_MIDI'::text, 'JOURNEE'::text, 'REPOS_HEBDO'::text, 'CONGE_ANNUEL'::text, 'ABSENCE_JUSTIFIEE'::text, 'ABSENCE_INJUSTIFIEE'::text]))),
    CONSTRAINT weekly_shift_assignments_start_time_check CHECK ((start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text))
);

CREATE TABLE IF NOT EXISTS public.work_shifts (
    id uuid DEFAULT uuid_generate_v4() NOT NULL,
    tenant_id uuid NOT NULL,
    station_id uuid NOT NULL,
    washer_id uuid NOT NULL,
    date_iso date NOT NULL,
    shift_type text NOT NULL,
    start_time text NOT NULL,
    end_time text NOT NULL,
    status text DEFAULT 'PLANIFIE'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT work_shifts_pkey PRIMARY KEY (id),
    CONSTRAINT work_shifts_station_id_washer_id_date_iso_key UNIQUE (station_id, washer_id, date_iso),
    CONSTRAINT work_shifts_end_time_check CHECK ((end_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text)),
    CONSTRAINT work_shifts_shift_type_check CHECK ((shift_type = ANY (ARRAY['MATIN'::text, 'APRES_MIDI'::text, 'JOURNEE'::text]))),
    CONSTRAINT work_shifts_start_time_check CHECK ((start_time ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'::text)),
    CONSTRAINT work_shifts_status_check CHECK ((status = ANY (ARRAY['PLANIFIE'::text, 'PRESENT'::text, 'EN_RETARD'::text, 'ABSENT'::text, 'CONGE'::text])))
);

-- ----------------------------------------------------------------------------
-- Clés étrangères (ajoutées après les tables pour garantir l'ordre de création)
-- ----------------------------------------------------------------------------

ALTER TABLE public.access_grants DROP CONSTRAINT IF EXISTS access_grants_grantee_user_id_fkey, ADD CONSTRAINT access_grants_grantee_user_id_fkey FOREIGN KEY (grantee_user_id) REFERENCES auth.users(id);
ALTER TABLE public.access_grants DROP CONSTRAINT IF EXISTS access_grants_grantor_user_id_fkey, ADD CONSTRAINT access_grants_grantor_user_id_fkey FOREIGN KEY (grantor_user_id) REFERENCES auth.users(id);
ALTER TABLE public.access_grants DROP CONSTRAINT IF EXISTS access_grants_station_id_fkey, ADD CONSTRAINT access_grants_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id);
ALTER TABLE public.access_grants DROP CONSTRAINT IF EXISTS access_grants_tenant_id_fkey, ADD CONSTRAINT access_grants_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.admin_audit_logs DROP CONSTRAINT IF EXISTS admin_audit_logs_actor_user_id_fkey, ADD CONSTRAINT admin_audit_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id);

ALTER TABLE public.cash_expenses DROP CONSTRAINT IF EXISTS cash_expenses_session_id_fkey, ADD CONSTRAINT cash_expenses_session_id_fkey FOREIGN KEY (session_id) REFERENCES cash_sessions(id);

ALTER TABLE public.cash_ledger_entries DROP CONSTRAINT IF EXISTS cash_ledger_entries_parent_entry_id_fkey, ADD CONSTRAINT cash_ledger_entries_parent_entry_id_fkey FOREIGN KEY (parent_entry_id) REFERENCES cash_ledger_entries(id);
ALTER TABLE public.cash_ledger_entries DROP CONSTRAINT IF EXISTS cash_ledger_entries_station_id_fkey, ADD CONSTRAINT cash_ledger_entries_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id);
ALTER TABLE public.cash_ledger_entries DROP CONSTRAINT IF EXISTS cash_ledger_entries_tenant_id_fkey, ADD CONSTRAINT cash_ledger_entries_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.cash_refunds DROP CONSTRAINT IF EXISTS cash_refunds_parent_entry_id_fkey, ADD CONSTRAINT cash_refunds_parent_entry_id_fkey FOREIGN KEY (parent_entry_id) REFERENCES cash_ledger_entries(id) ON DELETE RESTRICT;
ALTER TABLE public.cash_refunds DROP CONSTRAINT IF EXISTS cash_refunds_recorded_by_fkey, ADD CONSTRAINT cash_refunds_recorded_by_fkey FOREIGN KEY (recorded_by) REFERENCES auth.users(id);
ALTER TABLE public.cash_refunds DROP CONSTRAINT IF EXISTS cash_refunds_session_id_fkey, ADD CONSTRAINT cash_refunds_session_id_fkey FOREIGN KEY (session_id) REFERENCES cash_sessions(id) ON DELETE RESTRICT;
ALTER TABLE public.cash_refunds DROP CONSTRAINT IF EXISTS cash_refunds_station_id_fkey, ADD CONSTRAINT cash_refunds_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.cash_refunds DROP CONSTRAINT IF EXISTS cash_refunds_tenant_id_fkey, ADD CONSTRAINT cash_refunds_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.cash_sessions DROP CONSTRAINT IF EXISTS cash_sessions_station_id_fkey, ADD CONSTRAINT cash_sessions_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id);
ALTER TABLE public.cash_sessions DROP CONSTRAINT IF EXISTS cash_sessions_tenant_id_fkey, ADD CONSTRAINT cash_sessions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.customers DROP CONSTRAINT IF EXISTS customers_tenant_id_fkey, ADD CONSTRAINT customers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.customers_loyalty DROP CONSTRAINT IF EXISTS customers_loyalty_tenant_id_fkey, ADD CONSTRAINT customers_loyalty_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.erp_memberships DROP CONSTRAINT IF EXISTS erp_memberships_station_id_fkey, ADD CONSTRAINT erp_memberships_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.erp_memberships DROP CONSTRAINT IF EXISTS erp_memberships_tenant_id_fkey, ADD CONSTRAINT erp_memberships_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.erp_memberships DROP CONSTRAINT IF EXISTS erp_memberships_user_id_fkey, ADD CONSTRAINT erp_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.idempotency_records DROP CONSTRAINT IF EXISTS idempotency_records_tenant_id_fkey, ADD CONSTRAINT idempotency_records_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.inventory_consumptions DROP CONSTRAINT IF EXISTS inventory_consumptions_inventory_item_id_fkey, ADD CONSTRAINT inventory_consumptions_inventory_item_id_fkey FOREIGN KEY (inventory_item_id) REFERENCES inventory_items(id);
ALTER TABLE public.inventory_consumptions DROP CONSTRAINT IF EXISTS inventory_consumptions_order_id_fkey, ADD CONSTRAINT inventory_consumptions_order_id_fkey FOREIGN KEY (order_id) REFERENCES wash_orders(id) ON DELETE CASCADE;
ALTER TABLE public.inventory_consumptions DROP CONSTRAINT IF EXISTS inventory_consumptions_station_id_fkey, ADD CONSTRAINT inventory_consumptions_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id);
ALTER TABLE public.inventory_consumptions DROP CONSTRAINT IF EXISTS inventory_consumptions_tenant_id_fkey, ADD CONSTRAINT inventory_consumptions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.inventory_items DROP CONSTRAINT IF EXISTS inventory_items_station_id_fkey, ADD CONSTRAINT inventory_items_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id);
ALTER TABLE public.inventory_items DROP CONSTRAINT IF EXISTS inventory_items_tenant_id_fkey, ADD CONSTRAINT inventory_items_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.permission_audit_logs DROP CONSTRAINT IF EXISTS permission_audit_logs_actor_user_id_fkey, ADD CONSTRAINT permission_audit_logs_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id);
ALTER TABLE public.permission_audit_logs DROP CONSTRAINT IF EXISTS permission_audit_logs_target_user_id_fkey, ADD CONSTRAINT permission_audit_logs_target_user_id_fkey FOREIGN KEY (target_user_id) REFERENCES auth.users(id);
ALTER TABLE public.permission_audit_logs DROP CONSTRAINT IF EXISTS permission_audit_logs_tenant_id_fkey, ADD CONSTRAINT permission_audit_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.plan_entitlements DROP CONSTRAINT IF EXISTS plan_entitlements_plan_code_fkey, ADD CONSTRAINT plan_entitlements_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES subscription_plans(code) ON DELETE CASCADE;

ALTER TABLE public.plan_versions DROP CONSTRAINT IF EXISTS plan_versions_created_by_fkey, ADD CONSTRAINT plan_versions_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.plan_versions DROP CONSTRAINT IF EXISTS plan_versions_plan_code_fkey, ADD CONSTRAINT plan_versions_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES subscription_plans(code) ON DELETE CASCADE;

ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_granted_by_fkey, ADD CONSTRAINT role_permissions_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES auth.users(id);
ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_permission_id_fkey, ADD CONSTRAINT role_permissions_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE;
ALTER TABLE public.role_permissions DROP CONSTRAINT IF EXISTS role_permissions_role_id_fkey, ADD CONSTRAINT role_permissions_role_id_fkey FOREIGN KEY (role_id) REFERENCES roles(id) ON DELETE CASCADE;

ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS roles_tenant_id_fkey, ADD CONSTRAINT roles_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.service_categories DROP CONSTRAINT IF EXISTS service_categories_tenant_id_fkey, ADD CONSTRAINT service_categories_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.service_prices DROP CONSTRAINT IF EXISTS service_prices_service_id_fkey, ADD CONSTRAINT service_prices_service_id_fkey FOREIGN KEY (service_id) REFERENCES services(id) ON DELETE CASCADE;
ALTER TABLE public.service_prices DROP CONSTRAINT IF EXISTS service_prices_vehicle_category_id_fkey, ADD CONSTRAINT service_prices_vehicle_category_id_fkey FOREIGN KEY (vehicle_category_id) REFERENCES vehicle_categories(id) ON DELETE CASCADE;

ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_category_id_fkey, ADD CONSTRAINT services_category_id_fkey FOREIGN KEY (category_id) REFERENCES service_categories(id);
ALTER TABLE public.services DROP CONSTRAINT IF EXISTS services_tenant_id_fkey, ADD CONSTRAINT services_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.sms_gateway_configs DROP CONSTRAINT IF EXISTS sms_gateway_configs_tenant_id_fkey, ADD CONSTRAINT sms_gateway_configs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.sms_message_logs DROP CONSTRAINT IF EXISTS sms_message_logs_station_id_fkey, ADD CONSTRAINT sms_message_logs_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.sms_message_logs DROP CONSTRAINT IF EXISTS sms_message_logs_tenant_id_fkey, ADD CONSTRAINT sms_message_logs_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.sms_message_logs DROP CONSTRAINT IF EXISTS sms_message_logs_ticket_id_fkey, ADD CONSTRAINT sms_message_logs_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES wash_tickets(id) ON DELETE SET NULL;

ALTER TABLE public.staff_leave_requests DROP CONSTRAINT IF EXISTS staff_leave_requests_station_id_fkey, ADD CONSTRAINT staff_leave_requests_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.staff_leave_requests DROP CONSTRAINT IF EXISTS staff_leave_requests_tenant_id_fkey, ADD CONSTRAINT staff_leave_requests_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.staff_leave_requests DROP CONSTRAINT IF EXISTS staff_leave_requests_washer_id_fkey, ADD CONSTRAINT staff_leave_requests_washer_id_fkey FOREIGN KEY (washer_id) REFERENCES washers(id) ON DELETE CASCADE;

ALTER TABLE public.station_memberships DROP CONSTRAINT IF EXISTS station_memberships_station_id_fkey, ADD CONSTRAINT station_memberships_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.station_memberships DROP CONSTRAINT IF EXISTS station_memberships_user_id_fkey, ADD CONSTRAINT station_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.station_settings DROP CONSTRAINT IF EXISTS station_settings_station_id_fkey, ADD CONSTRAINT station_settings_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;

ALTER TABLE public.stations DROP CONSTRAINT IF EXISTS stations_tenant_id_fkey, ADD CONSTRAINT stations_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE RESTRICT;

ALTER TABLE public.subscription_events DROP CONSTRAINT IF EXISTS subscription_events_actor_user_id_fkey, ADD CONSTRAINT subscription_events_actor_user_id_fkey FOREIGN KEY (actor_user_id) REFERENCES auth.users(id);
ALTER TABLE public.subscription_events DROP CONSTRAINT IF EXISTS subscription_events_new_plan_code_fkey, ADD CONSTRAINT subscription_events_new_plan_code_fkey FOREIGN KEY (new_plan_code) REFERENCES subscription_plans(code);
ALTER TABLE public.subscription_events DROP CONSTRAINT IF EXISTS subscription_events_previous_plan_code_fkey, ADD CONSTRAINT subscription_events_previous_plan_code_fkey FOREIGN KEY (previous_plan_code) REFERENCES subscription_plans(code);
ALTER TABLE public.subscription_events DROP CONSTRAINT IF EXISTS subscription_events_subscription_id_fkey, ADD CONSTRAINT subscription_events_subscription_id_fkey FOREIGN KEY (subscription_id) REFERENCES subscriptions(id) ON DELETE SET NULL;
ALTER TABLE public.subscription_events DROP CONSTRAINT IF EXISTS subscription_events_tenant_id_fkey, ADD CONSTRAINT subscription_events_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.subscription_payments DROP CONSTRAINT IF EXISTS subscription_payments_plan_code_fkey, ADD CONSTRAINT subscription_payments_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES subscription_plans(code);
ALTER TABLE public.subscription_payments DROP CONSTRAINT IF EXISTS subscription_payments_tenant_id_fkey, ADD CONSTRAINT subscription_payments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.subscription_requests DROP CONSTRAINT IF EXISTS subscription_requests_plan_code_fkey, ADD CONSTRAINT subscription_requests_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES subscription_plans(code);
ALTER TABLE public.subscription_requests DROP CONSTRAINT IF EXISTS subscription_requests_requested_by_fkey, ADD CONSTRAINT subscription_requests_requested_by_fkey FOREIGN KEY (requested_by) REFERENCES auth.users(id);
ALTER TABLE public.subscription_requests DROP CONSTRAINT IF EXISTS subscription_requests_reviewed_by_fkey, ADD CONSTRAINT subscription_requests_reviewed_by_fkey FOREIGN KEY (reviewed_by) REFERENCES auth.users(id);
ALTER TABLE public.subscription_requests DROP CONSTRAINT IF EXISTS subscription_requests_tenant_id_fkey, ADD CONSTRAINT subscription_requests_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_plan_code_fkey, ADD CONSTRAINT subscriptions_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES subscription_plans(code);
ALTER TABLE public.subscriptions DROP CONSTRAINT IF EXISTS subscriptions_tenant_id_fkey, ADD CONSTRAINT subscriptions_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.support_attachments DROP CONSTRAINT IF EXISTS support_attachments_message_id_fkey, ADD CONSTRAINT support_attachments_message_id_fkey FOREIGN KEY (message_id) REFERENCES support_messages(id) ON DELETE CASCADE;

ALTER TABLE public.support_messages DROP CONSTRAINT IF EXISTS support_messages_sender_id_fkey, ADD CONSTRAINT support_messages_sender_id_fkey FOREIGN KEY (sender_id) REFERENCES auth.users(id);
ALTER TABLE public.support_messages DROP CONSTRAINT IF EXISTS support_messages_ticket_id_fkey, ADD CONSTRAINT support_messages_ticket_id_fkey FOREIGN KEY (ticket_id) REFERENCES support_tickets(id) ON DELETE CASCADE;

ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_assigned_to_fkey, ADD CONSTRAINT support_tickets_assigned_to_fkey FOREIGN KEY (assigned_to) REFERENCES auth.users(id);
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_created_by_fkey, ADD CONSTRAINT support_tickets_created_by_fkey FOREIGN KEY (created_by) REFERENCES auth.users(id);
ALTER TABLE public.support_tickets DROP CONSTRAINT IF EXISTS support_tickets_tenant_id_fkey, ADD CONSTRAINT support_tickets_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.tenant_members DROP CONSTRAINT IF EXISTS tenant_members_invited_by_fkey, ADD CONSTRAINT tenant_members_invited_by_fkey FOREIGN KEY (invited_by) REFERENCES auth.users(id);
ALTER TABLE public.tenant_members DROP CONSTRAINT IF EXISTS tenant_members_tenant_id_fkey, ADD CONSTRAINT tenant_members_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.tenant_members DROP CONSTRAINT IF EXISTS tenant_members_user_id_fkey, ADD CONSTRAINT tenant_members_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.tenant_service_package_settings DROP CONSTRAINT IF EXISTS tenant_service_package_settings_package_id_fkey, ADD CONSTRAINT tenant_service_package_settings_package_id_fkey FOREIGN KEY (package_id) REFERENCES service_packages(id) ON DELETE CASCADE;
ALTER TABLE public.tenant_service_package_settings DROP CONSTRAINT IF EXISTS tenant_service_package_settings_tenant_id_fkey, ADD CONSTRAINT tenant_service_package_settings_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.tenants DROP CONSTRAINT IF EXISTS tenants_plan_code_fkey, ADD CONSTRAINT tenants_plan_code_fkey FOREIGN KEY (plan_code) REFERENCES subscription_plans(code);

ALTER TABLE public.user_permission_overrides DROP CONSTRAINT IF EXISTS user_permission_overrides_granted_by_fkey, ADD CONSTRAINT user_permission_overrides_granted_by_fkey FOREIGN KEY (granted_by) REFERENCES auth.users(id);
ALTER TABLE public.user_permission_overrides DROP CONSTRAINT IF EXISTS user_permission_overrides_permission_id_fkey, ADD CONSTRAINT user_permission_overrides_permission_id_fkey FOREIGN KEY (permission_id) REFERENCES permissions(id) ON DELETE CASCADE;
ALTER TABLE public.user_permission_overrides DROP CONSTRAINT IF EXISTS user_permission_overrides_tenant_id_fkey, ADD CONSTRAINT user_permission_overrides_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.user_permission_overrides DROP CONSTRAINT IF EXISTS user_permission_overrides_user_id_fkey, ADD CONSTRAINT user_permission_overrides_user_id_fkey FOREIGN KEY (user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.user_profiles DROP CONSTRAINT IF EXISTS user_profiles_auth_user_id_fkey, ADD CONSTRAINT user_profiles_auth_user_id_fkey FOREIGN KEY (auth_user_id) REFERENCES auth.users(id) ON DELETE CASCADE;

ALTER TABLE public.vehicle_categories DROP CONSTRAINT IF EXISTS vehicle_categories_tenant_id_fkey, ADD CONSTRAINT vehicle_categories_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.vehicles DROP CONSTRAINT IF EXISTS vehicles_category_id_fkey, ADD CONSTRAINT vehicles_category_id_fkey FOREIGN KEY (category_id) REFERENCES vehicle_categories(id);
ALTER TABLE public.vehicles DROP CONSTRAINT IF EXISTS vehicles_customer_id_fkey, ADD CONSTRAINT vehicles_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE SET NULL;
ALTER TABLE public.vehicles DROP CONSTRAINT IF EXISTS vehicles_tenant_id_fkey, ADD CONSTRAINT vehicles_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;

ALTER TABLE public.wash_bays DROP CONSTRAINT IF EXISTS wash_bays_station_id_fkey, ADD CONSTRAINT wash_bays_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id);
ALTER TABLE public.wash_bays DROP CONSTRAINT IF EXISTS wash_bays_tenant_id_fkey, ADD CONSTRAINT wash_bays_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.wash_order_items DROP CONSTRAINT IF EXISTS wash_order_items_order_id_fkey, ADD CONSTRAINT wash_order_items_order_id_fkey FOREIGN KEY (order_id) REFERENCES wash_orders(id) ON DELETE CASCADE;
ALTER TABLE public.wash_order_items DROP CONSTRAINT IF EXISTS wash_order_items_service_id_fkey, ADD CONSTRAINT wash_order_items_service_id_fkey FOREIGN KEY (service_id) REFERENCES services(id);

ALTER TABLE public.wash_orders DROP CONSTRAINT IF EXISTS wash_orders_bay_id_fkey, ADD CONSTRAINT wash_orders_bay_id_fkey FOREIGN KEY (bay_id) REFERENCES wash_bays(id);
ALTER TABLE public.wash_orders DROP CONSTRAINT IF EXISTS wash_orders_customer_id_fkey, ADD CONSTRAINT wash_orders_customer_id_fkey FOREIGN KEY (customer_id) REFERENCES customers(id);
ALTER TABLE public.wash_orders DROP CONSTRAINT IF EXISTS wash_orders_service_id_fkey, ADD CONSTRAINT wash_orders_service_id_fkey FOREIGN KEY (service_id) REFERENCES services(id);
ALTER TABLE public.wash_orders DROP CONSTRAINT IF EXISTS wash_orders_station_id_fkey, ADD CONSTRAINT wash_orders_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.wash_orders DROP CONSTRAINT IF EXISTS wash_orders_tenant_id_fkey, ADD CONSTRAINT wash_orders_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.wash_orders DROP CONSTRAINT IF EXISTS wash_orders_vehicle_id_fkey, ADD CONSTRAINT wash_orders_vehicle_id_fkey FOREIGN KEY (vehicle_id) REFERENCES vehicles(id);
ALTER TABLE public.wash_orders DROP CONSTRAINT IF EXISTS wash_orders_washer_id_fkey, ADD CONSTRAINT wash_orders_washer_id_fkey FOREIGN KEY (washer_id) REFERENCES washers(id);

ALTER TABLE public.wash_tickets DROP CONSTRAINT IF EXISTS wash_tickets_bay_id_fkey, ADD CONSTRAINT wash_tickets_bay_id_fkey FOREIGN KEY (bay_id) REFERENCES wash_bays(id);
ALTER TABLE public.wash_tickets DROP CONSTRAINT IF EXISTS wash_tickets_package_id_fkey, ADD CONSTRAINT wash_tickets_package_id_fkey FOREIGN KEY (package_id) REFERENCES service_packages(id);
ALTER TABLE public.wash_tickets DROP CONSTRAINT IF EXISTS wash_tickets_station_id_fkey, ADD CONSTRAINT wash_tickets_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id);
ALTER TABLE public.wash_tickets DROP CONSTRAINT IF EXISTS wash_tickets_tenant_id_fkey, ADD CONSTRAINT wash_tickets_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);
ALTER TABLE public.wash_tickets DROP CONSTRAINT IF EXISTS wash_tickets_washer_id_fkey, ADD CONSTRAINT wash_tickets_washer_id_fkey FOREIGN KEY (washer_id) REFERENCES washers(id);

ALTER TABLE public.washer_assignments DROP CONSTRAINT IF EXISTS washer_assignments_order_id_fkey, ADD CONSTRAINT washer_assignments_order_id_fkey FOREIGN KEY (order_id) REFERENCES wash_orders(id) ON DELETE SET NULL;
ALTER TABLE public.washer_assignments DROP CONSTRAINT IF EXISTS washer_assignments_station_id_fkey, ADD CONSTRAINT washer_assignments_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.washer_assignments DROP CONSTRAINT IF EXISTS washer_assignments_tenant_id_fkey, ADD CONSTRAINT washer_assignments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.washer_assignments DROP CONSTRAINT IF EXISTS washer_assignments_washer_id_fkey, ADD CONSTRAINT washer_assignments_washer_id_fkey FOREIGN KEY (washer_id) REFERENCES washers(id) ON DELETE CASCADE;

ALTER TABLE public.washers DROP CONSTRAINT IF EXISTS washers_station_id_fkey, ADD CONSTRAINT washers_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id);
ALTER TABLE public.washers DROP CONSTRAINT IF EXISTS washers_tenant_id_fkey, ADD CONSTRAINT washers_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id);

ALTER TABLE public.weekly_shift_assignments DROP CONSTRAINT IF EXISTS weekly_shift_assignments_station_id_fkey, ADD CONSTRAINT weekly_shift_assignments_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.weekly_shift_assignments DROP CONSTRAINT IF EXISTS weekly_shift_assignments_tenant_id_fkey, ADD CONSTRAINT weekly_shift_assignments_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.weekly_shift_assignments DROP CONSTRAINT IF EXISTS weekly_shift_assignments_washer_id_fkey, ADD CONSTRAINT weekly_shift_assignments_washer_id_fkey FOREIGN KEY (washer_id) REFERENCES washers(id) ON DELETE CASCADE;

ALTER TABLE public.work_shifts DROP CONSTRAINT IF EXISTS work_shifts_station_id_fkey, ADD CONSTRAINT work_shifts_station_id_fkey FOREIGN KEY (station_id) REFERENCES stations(id) ON DELETE CASCADE;
ALTER TABLE public.work_shifts DROP CONSTRAINT IF EXISTS work_shifts_tenant_id_fkey, ADD CONSTRAINT work_shifts_tenant_id_fkey FOREIGN KEY (tenant_id) REFERENCES tenants(id) ON DELETE CASCADE;
ALTER TABLE public.work_shifts DROP CONSTRAINT IF EXISTS work_shifts_washer_id_fkey, ADD CONSTRAINT work_shifts_washer_id_fkey FOREIGN KEY (washer_id) REFERENCES washers(id) ON DELETE CASCADE;

-- ----------------------------------------------------------------------------
-- Index non adossés à une contrainte (les index PK/UNIQUE sont créés avec
-- les contraintes ci-dessus)
-- ----------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_access_grants_grantee ON public.access_grants USING btree (grantee_user_id);
CREATE INDEX IF NOT EXISTS idx_access_grants_tenant ON public.access_grants USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_actor ON public.admin_audit_logs USING btree (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON public.admin_audit_logs USING btree (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_cash_refunds_parent ON public.cash_refunds USING btree (parent_entry_id);
CREATE INDEX IF NOT EXISTS idx_cash_refunds_session ON public.cash_refunds USING btree (session_id);
CREATE INDEX IF NOT EXISTS idx_customers_phone ON public.customers USING btree (phone);
CREATE INDEX IF NOT EXISTS idx_customers_plate ON public.customers USING btree (vehicle_plate);
CREATE INDEX IF NOT EXISTS idx_customers_tenant ON public.customers_loyalty USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_erp_memberships_tenant ON public.erp_memberships USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_permission_audit_actor ON public.permission_audit_logs USING btree (actor_user_id);
CREATE INDEX IF NOT EXISTS idx_permission_audit_tenant ON public.permission_audit_logs USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_plan_entitlements_code ON public.plan_entitlements USING btree (plan_code);
CREATE INDEX IF NOT EXISTS idx_plan_versions_code ON public.plan_versions USING btree (plan_code);
CREATE INDEX IF NOT EXISTS idx_role_permissions_permission ON public.role_permissions USING btree (permission_id);
CREATE INDEX IF NOT EXISTS idx_role_permissions_role ON public.role_permissions USING btree (role_id);
CREATE INDEX IF NOT EXISTS idx_roles_tenant ON public.roles USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_service_categories_tenant ON public.service_categories USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_service_prices_service ON public.service_prices USING btree (service_id);
CREATE INDEX IF NOT EXISTS idx_services_category ON public.services USING btree (category_id);
CREATE INDEX IF NOT EXISTS idx_services_tenant ON public.services USING btree (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_sms_auto_once ON public.sms_message_logs USING btree (tenant_id, ticket_id) WHERE ((trigger_type = 'AUTO_VEHICLE_READY'::text) AND (ticket_id IS NOT NULL));
CREATE INDEX IF NOT EXISTS idx_sms_station_created ON public.sms_message_logs USING btree (tenant_id, station_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_staff_leaves_station ON public.staff_leave_requests USING btree (tenant_id, station_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_station_memberships_station ON public.station_memberships USING btree (station_id);
CREATE INDEX IF NOT EXISTS idx_station_memberships_user ON public.station_memberships USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_subscription_events_tenant ON public.subscription_events USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_subscription_events_type ON public.subscription_events USING btree (event_type);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_status ON public.subscription_requests USING btree (status);
CREATE INDEX IF NOT EXISTS idx_subscription_requests_tenant ON public.subscription_requests USING btree (tenant_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_subscription_requests_tenant_active ON public.subscription_requests USING btree (tenant_id) WHERE (status = ANY (ARRAY['PENDING_REVIEW'::text, 'APPROVED'::text, 'ACTIVE'::text]));
CREATE INDEX IF NOT EXISTS idx_support_attachments_message ON public.support_attachments USING btree (message_id);
CREATE INDEX IF NOT EXISTS idx_support_messages_ticket ON public.support_messages USING btree (ticket_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_status ON public.support_tickets USING btree (status);
CREATE INDEX IF NOT EXISTS idx_support_tickets_tenant ON public.support_tickets USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_tenant ON public.tenant_members USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_tenant_members_user ON public.tenant_members USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_permission_overrides_tenant ON public.user_permission_overrides USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_permission_overrides_user ON public.user_permission_overrides USING btree (user_id);
CREATE INDEX IF NOT EXISTS idx_user_profiles_auth ON public.user_profiles USING btree (auth_user_id);
CREATE INDEX IF NOT EXISTS idx_vehicle_categories_tenant ON public.vehicle_categories USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_customer ON public.vehicles USING btree (customer_id);
CREATE INDEX IF NOT EXISTS idx_vehicles_plate ON public.vehicles USING btree (license_plate);
CREATE INDEX IF NOT EXISTS idx_vehicles_tenant ON public.vehicles USING btree (tenant_id);
CREATE INDEX IF NOT EXISTS idx_wash_bays_tenant_station ON public.wash_bays USING btree (tenant_id, station_id);
CREATE INDEX IF NOT EXISTS idx_wash_order_items_order ON public.wash_order_items USING btree (order_id);
CREATE INDEX IF NOT EXISTS idx_wash_orders_plate ON public.wash_orders USING btree (license_plate);
CREATE INDEX IF NOT EXISTS idx_wash_orders_status ON public.wash_orders USING btree (status);
CREATE INDEX IF NOT EXISTS idx_wash_orders_tenant_station ON public.wash_orders USING btree (tenant_id, station_id);
CREATE INDEX IF NOT EXISTS idx_tickets_paid_at ON public.wash_tickets USING btree (paid_at);
CREATE INDEX IF NOT EXISTS idx_tickets_plate ON public.wash_tickets USING btree (license_plate);
CREATE INDEX IF NOT EXISTS idx_tickets_status ON public.wash_tickets USING btree (status);
CREATE INDEX IF NOT EXISTS idx_wash_tickets_tenant_station ON public.wash_tickets USING btree (tenant_id, station_id);
CREATE INDEX IF NOT EXISTS idx_washer_assignments_station ON public.washer_assignments USING btree (station_id);
CREATE INDEX IF NOT EXISTS idx_washer_assignments_washer ON public.washer_assignments USING btree (washer_id);
CREATE INDEX IF NOT EXISTS idx_washers_tenant_station ON public.washers USING btree (tenant_id, station_id);
CREATE INDEX IF NOT EXISTS idx_weekly_shifts_week ON public.weekly_shift_assignments USING btree (tenant_id, station_id, week_start_iso);
CREATE INDEX IF NOT EXISTS idx_work_shifts_station_date ON public.work_shifts USING btree (station_id, date_iso);

-- ----------------------------------------------------------------------------
-- Triggers de table
-- ----------------------------------------------------------------------------

DROP TRIGGER IF EXISTS trg_cash_ledger_immutable ON public.cash_ledger_entries;
CREATE TRIGGER trg_cash_ledger_immutable BEFORE DELETE OR UPDATE ON public.cash_ledger_entries FOR EACH ROW EXECUTE FUNCTION forbid_ledger_mutation();

DROP TRIGGER IF EXISTS trg_erp_membership_claims ON public.erp_memberships;
CREATE TRIGGER trg_erp_membership_claims AFTER INSERT OR DELETE OR UPDATE ON public.erp_memberships FOR EACH ROW EXECUTE FUNCTION erp_sync_membership_claims();
