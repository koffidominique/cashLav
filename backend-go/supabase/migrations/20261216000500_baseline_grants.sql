-- ============================================================================
-- Baseline — grants (rôles et privilèges)
-- Extrait de la base Supabase "erpLav" (projet slnebsvuynumpeflnlkd)
-- le 2026-12-16. Ne pas modifier à la main : régénérer depuis la base.
--
-- Rôles présents sur la base (rôles standards Supabase, aucun rôle personnalisé) :
--   anon, authenticated, authenticator, service_role, supabase_* , pgbouncer,
--   dashboard_user, postgres et les rôles de prédilection pg_*.
-- Seuls les grants applicatifs sont reproduits ici.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- Schémas
-- ----------------------------------------------------------------------------
GRANT USAGE ON SCHEMA public TO PUBLIC;
GRANT USAGE ON SCHEMA public TO anon, authenticated, postgres, service_role;
GRANT CREATE, USAGE ON SCHEMA public TO pg_database_owner;

GRANT USAGE ON SCHEMA private TO authenticated;
GRANT CREATE, USAGE ON SCHEMA private TO postgres;

-- ----------------------------------------------------------------------------
-- Privilèges par défaut dans public (exposition API Supabase)
-- ----------------------------------------------------------------------------
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, postgres, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, postgres, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO anon, authenticated, postgres, service_role;

-- ----------------------------------------------------------------------------
-- Tables : ALL pour les rôles API sur la quasi-totalité des tables.
-- admin_audit_logs et idempotency_records sont réservés au serveur
-- (postgres + service_role uniquement).
-- ----------------------------------------------------------------------------
REVOKE ALL ON public.admin_audit_logs FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.idempotency_records FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.admin_audit_logs TO postgres, service_role;
GRANT ALL ON public.idempotency_records TO postgres, service_role;

GRANT ALL ON public.access_grants TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.audit_logs TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.cash_expenses TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.cash_ledger_entries TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.cash_refunds TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.cash_sessions TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.customers TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.customers_loyalty TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.erp_memberships TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.inventory_consumptions TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.inventory_items TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.permission_audit_logs TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.permissions TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.plan_entitlements TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.plan_versions TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.role_permissions TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.roles TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.service_categories TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.service_packages TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.service_prices TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.services TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.sms_gateway_configs TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.sms_message_logs TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.staff_leave_requests TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.station_memberships TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.station_settings TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.stations TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.subscription_events TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.subscription_payments TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.subscription_plans TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.subscription_requests TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.subscriptions TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.support_attachments TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.support_messages TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.support_tickets TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.tenant_members TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.tenant_service_package_settings TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.tenants TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.user_permission_overrides TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.user_profiles TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.vehicle_categories TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.vehicles TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.wash_bays TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.wash_order_items TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.wash_orders TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.wash_tickets TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.washer_assignments TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.washers TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.weekly_shift_assignments TO anon, authenticated, postgres, service_role;
GRANT ALL ON public.work_shifts TO anon, authenticated, postgres, service_role;

-- ----------------------------------------------------------------------------
-- Fonctions
-- ----------------------------------------------------------------------------
GRANT EXECUTE ON FUNCTION public.erp_claim_tenant_id() TO PUBLIC, anon, authenticated, postgres, service_role;
GRANT EXECUTE ON FUNCTION public.erp_claim_station_id() TO PUBLIC, anon, authenticated, postgres, service_role;
GRANT EXECUTE ON FUNCTION public.forbid_ledger_mutation() TO PUBLIC, anon, authenticated, postgres, service_role;

REVOKE ALL ON FUNCTION public.erp_sync_membership_claims() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.erp_sync_membership_claims() TO postgres, service_role;

REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.rls_auto_enable() TO postgres, service_role;

REVOKE ALL ON FUNCTION private.erp_is_tenant_owner(uuid) FROM PUBLIC, anon, service_role;
GRANT EXECUTE ON FUNCTION private.erp_is_tenant_owner(uuid) TO authenticated, postgres;
