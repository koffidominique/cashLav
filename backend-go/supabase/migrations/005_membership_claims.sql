-- Synchronise les rôles ERP administrés vers les claims Supabase Auth.
-- L'utilisateur doit renouveler son jeton après modification d'un rattachement.
ALTER TABLE erp_memberships ADD COLUMN IF NOT EXISTS station_ids UUID[] NOT NULL DEFAULT '{}'::uuid[];

CREATE OR REPLACE FUNCTION erp_sync_membership_claims()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, auth AS $$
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
END; $$;
REVOKE ALL ON FUNCTION erp_sync_membership_claims() FROM PUBLIC;
DROP TRIGGER IF EXISTS trg_erp_membership_claims ON erp_memberships;
CREATE TRIGGER trg_erp_membership_claims AFTER INSERT OR UPDATE OR DELETE ON erp_memberships FOR EACH ROW EXECUTE FUNCTION erp_sync_membership_claims();
