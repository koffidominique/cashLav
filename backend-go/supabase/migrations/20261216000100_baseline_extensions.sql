-- ============================================================================
-- Baseline — extensions
-- Extrait de la base Supabase "erpLav" (projet slnebsvuynumpeflnlkd)
-- le 2026-12-16. Ne pas modifier à la main : régénérer depuis la base.
--
-- Extensions présentes sur la base :
--   pg_stat_statements 1.11  (gérée par la plateforme Supabase)
--   pgcrypto 1.3             (installée dans le schéma extensions)
--   plpgsql 1.0              (toujours présente, non supprimable)
--   supabase_vault 0.3.2     (gérée par la plateforme Supabase)
--   uuid-ossp 1.1            (installée dans le schéma extensions)
-- Seules les extensions nécessaires au schéma applicatif sont créées ici.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;
