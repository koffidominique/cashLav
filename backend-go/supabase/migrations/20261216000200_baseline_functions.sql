-- ============================================================================
-- Baseline — schéma private, fonctions et déclencheur d'événements
-- Extrait de la base Supabase "erpLav" (projet slnebsvuynumpeflnlkd)
-- le 2026-12-16. Ne pas modifier à la main : régénérer depuis la base.
-- ============================================================================

CREATE SCHEMA IF NOT EXISTS private;

-- ----------------------------------------------------------------------------
-- private.erp_is_tenant_owner : utilisé par les politiques RLS (propriétaire)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION private.erp_is_tenant_owner(p_tenant_id uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
  SELECT EXISTS (
    SELECT 1
    FROM public.erp_memberships em
    WHERE em.user_id = (SELECT auth.uid())
      AND em.tenant_id = p_tenant_id
      AND em.role = 'OWNER'
  );
$function$;

-- ----------------------------------------------------------------------------
-- public.erp_claim_tenant_id / erp_claim_station_id : claims JWT / GUC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.erp_claim_tenant_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ SELECT CASE WHEN COALESCE(auth.jwt()->'app_metadata'->>'tenant_id', auth.jwt()->>'tenant_id', current_setting('app.tenant_id',true)) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN COALESCE(auth.jwt()->'app_metadata'->>'tenant_id', auth.jwt()->>'tenant_id', current_setting('app.tenant_id',true))::uuid END; $function$;

CREATE OR REPLACE FUNCTION public.erp_claim_station_id()
 RETURNS uuid
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$ SELECT CASE WHEN COALESCE(auth.jwt()->'app_metadata'->>'station_id', auth.jwt()->>'station_id', current_setting('app.station_id',true)) ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' THEN COALESCE(auth.jwt()->'app_metadata'->>'station_id', auth.jwt()->>'station_id', current_setting('app.station_id',true))::uuid END; $function$;

-- ----------------------------------------------------------------------------
-- public.erp_sync_membership_claims : trigger de synchronisation auth.users
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.erp_sync_membership_claims()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'auth'
AS $function$
DECLARE
  target_user UUID;
  selected erp_memberships%ROWTYPE;
  station_ids UUID[];
  default_station UUID;
BEGIN
  IF TG_OP = 'DELETE' THEN target_user := OLD.user_id; ELSE target_user := NEW.user_id; END IF;
  SELECT m.* INTO selected FROM erp_memberships m WHERE m.user_id=target_user ORDER BY m.created_at DESC, m.tenant_id LIMIT 1;
  IF NOT FOUND THEN
    UPDATE auth.users SET raw_app_meta_data=(COALESCE(raw_app_meta_data,'{}'::jsonb) - ARRAY['erp_role','tenant_id','station_id','station_ids','tenant_name','station_name','station_code','commune','plan_code']) WHERE id=target_user;
    RETURN NULL;
  END IF;
  IF selected.station_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM stations WHERE id=selected.station_id AND tenant_id=selected.tenant_id) THEN RAISE EXCEPTION 'Station incompatible avec l’entreprise'; END IF;
  IF EXISTS (SELECT 1 FROM unnest(selected.station_ids) requested(id) LEFT JOIN stations s ON s.id=requested.id AND s.tenant_id=selected.tenant_id WHERE s.id IS NULL) THEN RAISE EXCEPTION 'Une station n’appartient pas à l’entreprise'; END IF;
  IF selected.station_ids IS NULL OR cardinality(selected.station_ids)=0 THEN
    IF selected.station_id IS NOT NULL THEN station_ids:=ARRAY[selected.station_id];
    ELSIF selected.role IN ('TENANT_ADMIN','SUPERADMIN') THEN SELECT array_agg(s.id ORDER BY s.created_at,s.id) INTO station_ids FROM stations s WHERE s.tenant_id=selected.tenant_id AND s.is_active;
    END IF;
  ELSE station_ids:=selected.station_ids;
  END IF;
  IF selected.station_id IS NOT NULL THEN default_station:=selected.station_id;
  ELSIF cardinality(station_ids)>0 THEN default_station:=station_ids[1]; END IF;
  UPDATE auth.users SET raw_app_meta_data=COALESCE(raw_app_meta_data,'{}'::jsonb) || jsonb_build_object('erp_role',selected.role,'tenant_id',selected.tenant_id,'station_id',default_station,'station_ids',COALESCE(station_ids,'{}'::uuid[]),'tenant_name',(SELECT name FROM tenants WHERE id=selected.tenant_id),'station_name',(SELECT name FROM stations WHERE id=default_station),'station_code',(SELECT code FROM stations WHERE id=default_station),'commune',(SELECT commune FROM stations WHERE id=default_station),'plan_code',(SELECT plan_code FROM tenants WHERE id=selected.tenant_id)) WHERE id=target_user;
  RETURN NULL;
END; $function$;

-- ----------------------------------------------------------------------------
-- public.forbid_ledger_mutation : trigger d'immutabilité du grand livre
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.forbid_ledger_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$ BEGIN RAISE EXCEPTION 'Les écritures du grand livre financier sont irréversibles. Créez une écriture compensatoire.'; END; $function$;

-- ----------------------------------------------------------------------------
-- public.rls_auto_enable : active automatiquement RLS sur toute table créée
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.rls_auto_enable()
 RETURNS event_trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
DECLARE
  cmd record;
  tbl name;
BEGIN
  FOR cmd IN
    SELECT *
    FROM pg_event_trigger_ddl_commands()
    WHERE command_tag IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      AND object_type IN ('table','partitioned table')
  LOOP
     IF cmd.schema_name IS NOT NULL AND cmd.schema_name IN ('public') AND cmd.schema_name NOT IN ('pg_catalog','information_schema') AND cmd.schema_name NOT LIKE 'pg_toast%' AND cmd.schema_name NOT LIKE 'pg_temp%' THEN
      BEGIN
        SELECT c.relname INTO tbl FROM pg_catalog.pg_class c WHERE c.oid = cmd.objid;
        EXECUTE format('alter table if exists %I.%I enable row level security', cmd.schema_name, tbl);
        RAISE LOG 'rls_auto_enable: enabled RLS on %', cmd.object_identity;
      EXCEPTION
        WHEN OTHERS THEN
          RAISE LOG 'rls_auto_enable: failed to enable RLS on %', cmd.object_identity;
      END;
     ELSE
        RAISE LOG 'rls_auto_enable: skip % (either system schema or not in enforced list: %.)', cmd.object_identity, cmd.schema_name;
     END IF;
  END LOOP;
END;
$function$;

-- ----------------------------------------------------------------------------
-- Déclencheur d'événements "ensure_rls" (les autres event triggers de la base
-- sont gérés par la plateforme Supabase et ne font pas partie des migrations).
-- ----------------------------------------------------------------------------
DROP EVENT TRIGGER IF EXISTS ensure_rls;
CREATE EVENT TRIGGER ensure_rls ON ddl_command_end
  WHEN TAG IN ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  EXECUTE FUNCTION public.rls_auto_enable();
