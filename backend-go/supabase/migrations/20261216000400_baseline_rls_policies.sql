-- ============================================================================
-- Baseline — Row Level Security et politiques
-- Extrait de la base Supabase "erpLav" (projet slnebsvuynumpeflnlkd)
-- le 2026-12-16. Ne pas modifier à la main : régénérer depuis la base.
-- 52 tables avec RLS activé (aucune en FORCE), 76 politiques.
-- ============================================================================

ALTER TABLE public.access_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_ledger_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers_loyalty ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.erp_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.idempotency_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_consumptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permission_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_entitlements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.plan_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_packages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_prices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.services ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_gateway_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sms_message_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_service_package_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_permission_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicle_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wash_bays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wash_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wash_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wash_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.washer_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.washers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.weekly_shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.work_shifts ENABLE ROW LEVEL SECURITY;

-- ----------------------------------------------------------------------------
-- access_grants
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS access_grants_owner_write ON public.access_grants;
CREATE POLICY access_grants_owner_write ON public.access_grants AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK ((private.erp_is_tenant_owner(tenant_id) AND ((station_id IS NULL) OR (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = access_grants.station_id) AND (s.tenant_id = access_grants.tenant_id)))))));

DROP POLICY IF EXISTS access_grants_read ON public.access_grants;
CREATE POLICY access_grants_read ON public.access_grants AS PERMISSIVE FOR SELECT TO authenticated
  USING (((grantee_user_id = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(tenant_id)));

-- ----------------------------------------------------------------------------
-- admin_audit_logs
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS admin_audit_logs_server_only ON public.admin_audit_logs;
CREATE POLICY admin_audit_logs_server_only ON public.admin_audit_logs AS PERMISSIVE FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- ----------------------------------------------------------------------------
-- audit_logs
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS audit_logs_server_only ON public.audit_logs;
CREATE POLICY audit_logs_server_only ON public.audit_logs AS PERMISSIVE FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- ----------------------------------------------------------------------------
-- cash_expenses
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS cash_expenses_session_scope ON public.cash_expenses;
CREATE POLICY cash_expenses_session_scope ON public.cash_expenses AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1 FROM cash_sessions s WHERE ((s.id = cash_expenses.session_id) AND (s.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (s.station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM cash_sessions s WHERE ((s.id = cash_expenses.session_id) AND (s.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (s.station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))));

-- ----------------------------------------------------------------------------
-- cash_ledger_entries
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS ledger_tenant_station_insert ON public.cash_ledger_entries;
CREATE POLICY ledger_tenant_station_insert ON public.cash_ledger_entries AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND (private.erp_is_tenant_owner(tenant_id) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = cash_ledger_entries.station_id) AND (s.tenant_id = cash_ledger_entries.tenant_id))))));

DROP POLICY IF EXISTS ledger_tenant_station_read ON public.cash_ledger_entries;
CREATE POLICY ledger_tenant_station_read ON public.cash_ledger_entries AS PERMISSIVE FOR SELECT TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND (private.erp_is_tenant_owner(tenant_id) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))));

-- ----------------------------------------------------------------------------
-- cash_refunds
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS cash_refunds_owner_insert ON public.cash_refunds;
CREATE POLICY cash_refunds_owner_insert ON public.cash_refunds AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((private.erp_is_tenant_owner(tenant_id) AND (recorded_by = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = cash_refunds.station_id) AND (s.tenant_id = cash_refunds.tenant_id)))) AND (EXISTS ( SELECT 1 FROM cash_sessions cs WHERE ((cs.id = cash_refunds.session_id) AND (cs.tenant_id = cash_refunds.tenant_id) AND (cs.station_id = cash_refunds.station_id)))) AND (EXISTS ( SELECT 1 FROM cash_ledger_entries le WHERE ((le.id = cash_refunds.parent_entry_id) AND (le.tenant_id = cash_refunds.tenant_id) AND (le.station_id = cash_refunds.station_id))))));

DROP POLICY IF EXISTS cash_refunds_owner_read ON public.cash_refunds;
CREATE POLICY cash_refunds_owner_read ON public.cash_refunds AS PERMISSIVE FOR SELECT TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id));

-- ----------------------------------------------------------------------------
-- cash_sessions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS cash_sessions_station_scope ON public.cash_sessions;
CREATE POLICY cash_sessions_station_scope ON public.cash_sessions AS PERMISSIVE FOR ALL TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = cash_sessions.station_id) AND (s.tenant_id = cash_sessions.tenant_id))))));

-- ----------------------------------------------------------------------------
-- customers
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS customers_tenant_all ON public.customers;
CREATE POLICY customers_tenant_all ON public.customers AS PERMISSIVE FOR ALL TO authenticated
  USING ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)))
  WITH CHECK ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)));

-- ----------------------------------------------------------------------------
-- customers_loyalty
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS loyalty_tenant ON public.customers_loyalty;
CREATE POLICY loyalty_tenant ON public.customers_loyalty AS PERMISSIVE FOR SELECT TO authenticated
  USING ((tenant_id = erp_claim_tenant_id()));

-- ----------------------------------------------------------------------------
-- erp_memberships
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS erp_membership_self ON public.erp_memberships;
CREATE POLICY erp_membership_self ON public.erp_memberships AS PERMISSIVE FOR SELECT TO authenticated
  USING ((user_id = auth.uid()));

-- ----------------------------------------------------------------------------
-- idempotency_records
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS idempotency_records_server_only ON public.idempotency_records;
CREATE POLICY idempotency_records_server_only ON public.idempotency_records AS PERMISSIVE FOR ALL TO anon, authenticated
  USING (false)
  WITH CHECK (false);

-- ----------------------------------------------------------------------------
-- inventory_consumptions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS consumption_tenant_station_insert ON public.inventory_consumptions;
CREATE POLICY consumption_tenant_station_insert ON public.inventory_consumptions AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND (private.erp_is_tenant_owner(tenant_id) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = inventory_consumptions.station_id) AND (s.tenant_id = inventory_consumptions.tenant_id))))));

DROP POLICY IF EXISTS consumption_tenant_station_read ON public.inventory_consumptions;
CREATE POLICY consumption_tenant_station_read ON public.inventory_consumptions AS PERMISSIVE FOR SELECT TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND (private.erp_is_tenant_owner(tenant_id) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))));

-- ----------------------------------------------------------------------------
-- inventory_items
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS inventory_station_scope ON public.inventory_items;
CREATE POLICY inventory_station_scope ON public.inventory_items AS PERMISSIVE FOR ALL TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = inventory_items.station_id) AND (s.tenant_id = inventory_items.tenant_id))))));

-- ----------------------------------------------------------------------------
-- permission_audit_logs
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS permission_audit_owner_read ON public.permission_audit_logs;
CREATE POLICY permission_audit_owner_read ON public.permission_audit_logs AS PERMISSIVE FOR SELECT TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id));

-- ----------------------------------------------------------------------------
-- permissions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS permissions_authenticated_read ON public.permissions;
CREATE POLICY permissions_authenticated_read ON public.permissions AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

-- ----------------------------------------------------------------------------
-- plan_entitlements
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS plan_entitlements_authenticated_read ON public.plan_entitlements;
CREATE POLICY plan_entitlements_authenticated_read ON public.plan_entitlements AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

-- ----------------------------------------------------------------------------
-- plan_versions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS plan_versions_authenticated_read ON public.plan_versions;
CREATE POLICY plan_versions_authenticated_read ON public.plan_versions AS PERMISSIVE FOR SELECT TO authenticated
  USING (true);

-- ----------------------------------------------------------------------------
-- role_permissions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS role_permissions_owner_write ON public.role_permissions;
CREATE POLICY role_permissions_owner_write ON public.role_permissions AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1 FROM roles r WHERE ((r.id = role_permissions.role_id) AND private.erp_is_tenant_owner(r.tenant_id)))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM roles r WHERE ((r.id = role_permissions.role_id) AND private.erp_is_tenant_owner(r.tenant_id)))));

DROP POLICY IF EXISTS role_permissions_tenant_read ON public.role_permissions;
CREATE POLICY role_permissions_tenant_read ON public.role_permissions AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1 FROM roles r WHERE ((r.id = role_permissions.role_id) AND (r.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id))))));

-- ----------------------------------------------------------------------------
-- roles
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS roles_owner_write ON public.roles;
CREATE POLICY roles_owner_write ON public.roles AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK (private.erp_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS roles_tenant_read ON public.roles;
CREATE POLICY roles_tenant_read ON public.roles AS PERMISSIVE FOR SELECT TO authenticated
  USING ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)));

-- ----------------------------------------------------------------------------
-- service_categories
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS service_categories_owner_write ON public.service_categories;
CREATE POLICY service_categories_owner_write ON public.service_categories AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK (private.erp_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS service_categories_read ON public.service_categories;
CREATE POLICY service_categories_read ON public.service_categories AS PERMISSIVE FOR SELECT TO authenticated
  USING ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)));

-- ----------------------------------------------------------------------------
-- service_packages
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS service_packages_public_read ON public.service_packages;
CREATE POLICY service_packages_public_read ON public.service_packages AS PERMISSIVE FOR SELECT TO anon, authenticated
  USING (true);

-- ----------------------------------------------------------------------------
-- service_prices
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS service_prices_owner_write ON public.service_prices;
CREATE POLICY service_prices_owner_write ON public.service_prices AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1 FROM (services s JOIN vehicle_categories vc ON ((vc.id = service_prices.vehicle_category_id))) WHERE ((s.id = service_prices.service_id) AND private.erp_is_tenant_owner(s.tenant_id) AND (vc.tenant_id = s.tenant_id)))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM (services s JOIN vehicle_categories vc ON ((vc.id = service_prices.vehicle_category_id))) WHERE ((s.id = service_prices.service_id) AND private.erp_is_tenant_owner(s.tenant_id) AND (vc.tenant_id = s.tenant_id)))));

DROP POLICY IF EXISTS service_prices_tenant_read ON public.service_prices;
CREATE POLICY service_prices_tenant_read ON public.service_prices AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1 FROM (services s JOIN vehicle_categories vc ON ((vc.id = service_prices.vehicle_category_id))) WHERE ((s.id = service_prices.service_id) AND (s.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND (vc.tenant_id = s.tenant_id)))));

-- ----------------------------------------------------------------------------
-- services
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS services_owner_write ON public.services;
CREATE POLICY services_owner_write ON public.services AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK ((private.erp_is_tenant_owner(tenant_id) AND ((category_id IS NULL) OR (EXISTS ( SELECT 1 FROM service_categories c WHERE ((c.id = services.category_id) AND (c.tenant_id = services.tenant_id)))))));

DROP POLICY IF EXISTS services_read ON public.services;
CREATE POLICY services_read ON public.services AS PERMISSIVE FOR SELECT TO authenticated
  USING ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)));

-- ----------------------------------------------------------------------------
-- sms_gateway_configs
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS sms_config_tenant ON public.sms_gateway_configs;
CREATE POLICY sms_config_tenant ON public.sms_gateway_configs AS PERMISSIVE FOR SELECT TO authenticated
  USING ((tenant_id = erp_claim_tenant_id()));

-- ----------------------------------------------------------------------------
-- sms_message_logs
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS sms_logs_station ON public.sms_message_logs;
CREATE POLICY sms_logs_station ON public.sms_message_logs AS PERMISSIVE FOR SELECT TO authenticated
  USING (((tenant_id = erp_claim_tenant_id()) AND ((erp_claim_station_id() IS NULL) OR (station_id = erp_claim_station_id()))));

-- ----------------------------------------------------------------------------
-- staff_leave_requests
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS leaves_station ON public.staff_leave_requests;
CREATE POLICY leaves_station ON public.staff_leave_requests AS PERMISSIVE FOR SELECT TO authenticated
  USING (((tenant_id = erp_claim_tenant_id()) AND ((erp_claim_station_id() IS NULL) OR (station_id = erp_claim_station_id()))));

-- ----------------------------------------------------------------------------
-- station_memberships
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS station_memberships_owner_write ON public.station_memberships;
CREATE POLICY station_memberships_owner_write ON public.station_memberships AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = station_memberships.station_id) AND private.erp_is_tenant_owner(s.tenant_id)))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = station_memberships.station_id) AND private.erp_is_tenant_owner(s.tenant_id)))));

DROP POLICY IF EXISTS station_memberships_read ON public.station_memberships;
CREATE POLICY station_memberships_read ON public.station_memberships AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = station_memberships.station_id) AND (s.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((station_memberships.user_id = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(s.tenant_id))))));

-- ----------------------------------------------------------------------------
-- station_settings
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS station_settings_owner_write ON public.station_settings;
CREATE POLICY station_settings_owner_write ON public.station_settings AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = station_settings.station_id) AND private.erp_is_tenant_owner(s.tenant_id)))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = station_settings.station_id) AND private.erp_is_tenant_owner(s.tenant_id)))));

DROP POLICY IF EXISTS station_settings_tenant_read ON public.station_settings;
CREATE POLICY station_settings_tenant_read ON public.station_settings AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = station_settings.station_id) AND (s.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id))))));

-- ----------------------------------------------------------------------------
-- stations
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS stations_owner_manage ON public.stations;
CREATE POLICY stations_owner_manage ON public.stations AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK (private.erp_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS stations_tenant_read ON public.stations;
CREATE POLICY stations_tenant_read ON public.stations AS PERMISSIVE FOR SELECT TO authenticated
  USING ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)));

-- ----------------------------------------------------------------------------
-- subscription_events
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS subscription_events_owner_read ON public.subscription_events;
CREATE POLICY subscription_events_owner_read ON public.subscription_events AS PERMISSIVE FOR SELECT TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id));

-- ----------------------------------------------------------------------------
-- subscription_payments
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS subscription_payments_owner_read ON public.subscription_payments;
CREATE POLICY subscription_payments_owner_read ON public.subscription_payments AS PERMISSIVE FOR SELECT TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id));

-- ----------------------------------------------------------------------------
-- subscription_plans
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS subscription_plans_public_read ON public.subscription_plans;
CREATE POLICY subscription_plans_public_read ON public.subscription_plans AS PERMISSIVE FOR SELECT TO anon, authenticated
  USING (true);

-- ----------------------------------------------------------------------------
-- subscription_requests
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS subscription_requests_create ON public.subscription_requests;
CREATE POLICY subscription_requests_create ON public.subscription_requests AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND (requested_by = ( SELECT auth.uid() AS uid)) AND (status = ANY (ARRAY['DRAFT'::text, 'PENDING_REVIEW'::text]))));

DROP POLICY IF EXISTS subscription_requests_read ON public.subscription_requests;
CREATE POLICY subscription_requests_read ON public.subscription_requests AS PERMISSIVE FOR SELECT TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((requested_by = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(tenant_id))));

DROP POLICY IF EXISTS subscription_requests_review ON public.subscription_requests;
CREATE POLICY subscription_requests_review ON public.subscription_requests AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((private.erp_is_tenant_owner(tenant_id) AND (requested_by <> ( SELECT auth.uid() AS uid))))
  WITH CHECK ((private.erp_is_tenant_owner(tenant_id) AND (requested_by <> ( SELECT auth.uid() AS uid))));

-- ----------------------------------------------------------------------------
-- subscriptions
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS subscriptions_owner_read ON public.subscriptions;
CREATE POLICY subscriptions_owner_read ON public.subscriptions AS PERMISSIVE FOR SELECT TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id));

-- ----------------------------------------------------------------------------
-- support_attachments
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS support_attachments_create ON public.support_attachments;
CREATE POLICY support_attachments_create ON public.support_attachments AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((EXISTS ( SELECT 1 FROM (support_messages m JOIN support_tickets t ON ((t.id = m.ticket_id))) WHERE ((m.id = support_attachments.message_id) AND (m.sender_id = ( SELECT auth.uid() AS uid)) AND (t.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((t.created_by = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(t.tenant_id))))));

DROP POLICY IF EXISTS support_attachments_read ON public.support_attachments;
CREATE POLICY support_attachments_read ON public.support_attachments AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1 FROM (support_messages m JOIN support_tickets t ON ((t.id = m.ticket_id))) WHERE ((m.id = support_attachments.message_id) AND (t.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((t.created_by = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(t.tenant_id))))));

-- ----------------------------------------------------------------------------
-- support_messages
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS support_messages_create ON public.support_messages;
CREATE POLICY support_messages_create ON public.support_messages AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((sender_id = ( SELECT auth.uid() AS uid)) AND (EXISTS ( SELECT 1 FROM support_tickets t WHERE ((t.id = support_messages.ticket_id) AND (t.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((t.created_by = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(t.tenant_id))))) AND (sender_role =
CASE
    WHEN private.erp_is_tenant_owner(( SELECT t.tenant_id FROM support_tickets t WHERE (t.id = support_messages.ticket_id))) THEN 'OWNER'::text
    ELSE 'CLIENT'::text
END)));

DROP POLICY IF EXISTS support_messages_read ON public.support_messages;
CREATE POLICY support_messages_read ON public.support_messages AS PERMISSIVE FOR SELECT TO authenticated
  USING ((EXISTS ( SELECT 1 FROM support_tickets t WHERE ((t.id = support_messages.ticket_id) AND (t.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((t.created_by = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(t.tenant_id))))));

-- ----------------------------------------------------------------------------
-- support_tickets
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS support_tickets_create ON public.support_tickets;
CREATE POLICY support_tickets_create ON public.support_tickets AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND (created_by = ( SELECT auth.uid() AS uid)) AND (status = 'OPEN'::text)));

DROP POLICY IF EXISTS support_tickets_owner_update ON public.support_tickets;
CREATE POLICY support_tickets_owner_update ON public.support_tickets AS PERMISSIVE FOR UPDATE TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK (private.erp_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS support_tickets_read ON public.support_tickets;
CREATE POLICY support_tickets_read ON public.support_tickets AS PERMISSIVE FOR SELECT TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((created_by = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(tenant_id))));

-- ----------------------------------------------------------------------------
-- tenant_members
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS tenant_members_owner_write ON public.tenant_members;
CREATE POLICY tenant_members_owner_write ON public.tenant_members AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK (private.erp_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS tenant_members_read ON public.tenant_members;
CREATE POLICY tenant_members_read ON public.tenant_members AS PERMISSIVE FOR SELECT TO authenticated
  USING (((user_id = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(tenant_id)));

-- ----------------------------------------------------------------------------
-- tenant_service_package_settings
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS package_settings_owner_write ON public.tenant_service_package_settings;
CREATE POLICY package_settings_owner_write ON public.tenant_service_package_settings AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK (private.erp_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS package_settings_tenant_read ON public.tenant_service_package_settings;
CREATE POLICY package_settings_tenant_read ON public.tenant_service_package_settings AS PERMISSIVE FOR SELECT TO authenticated
  USING ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)));

-- ----------------------------------------------------------------------------
-- tenants
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS tenant_self_read ON public.tenants;
CREATE POLICY tenant_self_read ON public.tenants AS PERMISSIVE FOR SELECT TO authenticated
  USING ((id = erp_claim_tenant_id()));

-- ----------------------------------------------------------------------------
-- user_permission_overrides
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS permission_overrides_owner_write ON public.user_permission_overrides;
CREATE POLICY permission_overrides_owner_write ON public.user_permission_overrides AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK (private.erp_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS permission_overrides_read ON public.user_permission_overrides;
CREATE POLICY permission_overrides_read ON public.user_permission_overrides AS PERMISSIVE FOR SELECT TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((user_id = ( SELECT auth.uid() AS uid)) OR private.erp_is_tenant_owner(tenant_id))));

-- ----------------------------------------------------------------------------
-- user_profiles
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS user_profiles_self_insert ON public.user_profiles;
CREATE POLICY user_profiles_self_insert ON public.user_profiles AS PERMISSIVE FOR INSERT TO authenticated
  WITH CHECK ((auth_user_id = ( SELECT auth.uid() AS uid)));

DROP POLICY IF EXISTS user_profiles_self_select ON public.user_profiles;
CREATE POLICY user_profiles_self_select ON public.user_profiles AS PERMISSIVE FOR SELECT TO authenticated
  USING ((auth_user_id = ( SELECT auth.uid() AS uid)));

DROP POLICY IF EXISTS user_profiles_self_update ON public.user_profiles;
CREATE POLICY user_profiles_self_update ON public.user_profiles AS PERMISSIVE FOR UPDATE TO authenticated
  USING ((auth_user_id = ( SELECT auth.uid() AS uid)))
  WITH CHECK ((auth_user_id = ( SELECT auth.uid() AS uid)));

-- ----------------------------------------------------------------------------
-- vehicle_categories
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS vehicle_categories_owner_write ON public.vehicle_categories;
CREATE POLICY vehicle_categories_owner_write ON public.vehicle_categories AS PERMISSIVE FOR ALL TO authenticated
  USING (private.erp_is_tenant_owner(tenant_id))
  WITH CHECK (private.erp_is_tenant_owner(tenant_id));

DROP POLICY IF EXISTS vehicle_categories_read ON public.vehicle_categories;
CREATE POLICY vehicle_categories_read ON public.vehicle_categories AS PERMISSIVE FOR SELECT TO authenticated
  USING ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)));

-- ----------------------------------------------------------------------------
-- vehicles
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS vehicles_tenant_all ON public.vehicles;
CREATE POLICY vehicles_tenant_all ON public.vehicles AS PERMISSIVE FOR ALL TO authenticated
  USING ((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((customer_id IS NULL) OR (EXISTS ( SELECT 1 FROM customers c WHERE ((c.id = vehicles.customer_id) AND (c.tenant_id = vehicles.tenant_id))))) AND ((category_id IS NULL) OR (EXISTS ( SELECT 1 FROM vehicle_categories vc WHERE ((vc.id = vehicles.category_id) AND (vc.tenant_id = vehicles.tenant_id)))))));

-- ----------------------------------------------------------------------------
-- wash_bays
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS wash_bays_station_scope ON public.wash_bays;
CREATE POLICY wash_bays_station_scope ON public.wash_bays AS PERMISSIVE FOR ALL TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = wash_bays.station_id) AND (s.tenant_id = wash_bays.tenant_id))))));

-- ----------------------------------------------------------------------------
-- wash_order_items
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS wash_order_items_tenant_all ON public.wash_order_items;
CREATE POLICY wash_order_items_tenant_all ON public.wash_order_items AS PERMISSIVE FOR ALL TO authenticated
  USING ((EXISTS ( SELECT 1 FROM wash_orders o WHERE ((o.id = wash_order_items.order_id) AND (o.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id))))))
  WITH CHECK ((EXISTS ( SELECT 1 FROM wash_orders o WHERE ((o.id = wash_order_items.order_id) AND (o.tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id))))));

-- ----------------------------------------------------------------------------
-- wash_orders
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS wash_orders_tenant_all ON public.wash_orders;
CREATE POLICY wash_orders_tenant_all ON public.wash_orders AS PERMISSIVE FOR ALL TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = wash_orders.station_id) AND (s.tenant_id = wash_orders.tenant_id))))));

-- ----------------------------------------------------------------------------
-- wash_tickets
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS wash_tickets_station_scope ON public.wash_tickets;
CREATE POLICY wash_tickets_station_scope ON public.wash_tickets AS PERMISSIVE FOR ALL TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = wash_tickets.station_id) AND (s.tenant_id = wash_tickets.tenant_id))))));

-- ----------------------------------------------------------------------------
-- washer_assignments
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS washer_assignments_tenant_all ON public.washer_assignments;
CREATE POLICY washer_assignments_tenant_all ON public.washer_assignments AS PERMISSIVE FOR ALL TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = washer_assignments.station_id) AND (s.tenant_id = washer_assignments.tenant_id))))));

-- ----------------------------------------------------------------------------
-- washers
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS washers_station_scope ON public.washers;
CREATE POLICY washers_station_scope ON public.washers AS PERMISSIVE FOR ALL TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = washers.station_id) AND (s.tenant_id = washers.tenant_id))))));

-- ----------------------------------------------------------------------------
-- weekly_shift_assignments
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS shifts_station ON public.weekly_shift_assignments;
CREATE POLICY shifts_station ON public.weekly_shift_assignments AS PERMISSIVE FOR SELECT TO authenticated
  USING (((tenant_id = erp_claim_tenant_id()) AND ((erp_claim_station_id() IS NULL) OR (station_id = erp_claim_station_id()))));

-- ----------------------------------------------------------------------------
-- work_shifts
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS work_shifts_tenant_all ON public.work_shifts;
CREATE POLICY work_shifts_tenant_all ON public.work_shifts AS PERMISSIVE FOR ALL TO authenticated
  USING (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id)))))
  WITH CHECK (((tenant_id = ( SELECT erp_claim_tenant_id() AS erp_claim_tenant_id)) AND ((( SELECT erp_claim_station_id() AS erp_claim_station_id) IS NULL) OR (station_id = ( SELECT erp_claim_station_id() AS erp_claim_station_id))) AND (EXISTS ( SELECT 1 FROM stations s WHERE ((s.id = work_shifts.station_id) AND (s.tenant_id = work_shifts.tenant_id))))));
