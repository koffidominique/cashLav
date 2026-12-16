# Migrations de référence (baseline) — import Supabase → projet

Ces migrations ont été **importées depuis la base Supabase en production** (projet `erpLav`,
projet_ref `slnebsvuynumpeflnlkd`) le 2026-12-16, afin que ce répertoire reproduise
exactement le schéma réel de la base. Elles remplacent les anciennes migrations `001`–`009`
(qui étaient obsolètes et ne correspondaient plus à la base réelle).

## Contenu

| Fichier | Contenu |
|---|---|
| `20261216000100_baseline_extensions.sql` | Extensions `uuid-ossp` et `pgcrypto` (schéma `extensions`). |
| `20261216000200_baseline_functions.sql` | Schéma `private`, les 7 fonctions PL/pgSQL (`erp_claim_*`, `erp_sync_membership_claims`, `forbid_ledger_mutation`, `rls_auto_enable`, `private.erp_is_tenant_owner`) et le trigger d'événement `ensure_rls` (active automatiquement RLS sur les nouvelles tables). |
| `20261216000300_baseline_tables.sql` | Les 52 tables publiques : colonnes, DEFAULT, NOT NULL, clés primaires, UNIQUE, CHECK, les 116 clés étrangères, les 58 index métier et les 2 triggers de table (`trg_cash_ledger_immutable`, `trg_erp_membership_claims`). |
| `20261216000400_baseline_rls_policies.sql` | RLS activé sur les 52 tables + les 76 politiques (verbatim depuis la base). |
| `20261216000500_baseline_grants.sql` | Grants par table/fonction/schéma, REVOKE explicites et privilèges par défaut (`ALTER DEFAULT PRIVILEGES`) pour `anon`, `authenticated`, `service_role`, `postgres`. |
| `20261216000600_baseline_seed.sql` | Données de référence : les 2 lignes de `subscription_plans` (`STARTER`, `PRO`) avec leurs entitlements JSONB complets (`ON CONFLICT (code) DO UPDATE`). |

Les autres tables ne contiennent que des données utilisateur/runtime (pas de seed).

## Application

```bash
# Via Supabase CLI (recommandé)
supabase db push          # applique les migrations dans l'ordre

# Ou directement
psql "$DATABASE_URL" -f backend-go/supabase/migrations/20261216000100_baseline_extensions.sql
# … dans l'ordre 002 → 006
```

Toutes les instructions sont **idempotentes** (`IF NOT EXISTS`, `DROP POLICY IF EXISTS` +
`CREATE POLICY`, `DROP CONSTRAINT IF EXISTS, ADD CONSTRAINT`, seed avec `ON CONFLICT`) :
une nouvelle exécution ne casse rien et ramène la base vers l'état de référence.

L'ordre est important : le trigger d'événement `ensure_rls` est créé dans `002`, **avant**
les tables de `003`, ce qui reproduit la base réelle où RLS est activé automatiquement
comme sur toutes les tables existantes.

Les 6 migrations ont été **effectuées sur la base de production** le 2026-12-16 ;
l'historique Supabase (`list_migrations`) porte les entrées `baseline_extensions`,
`baseline_functions`, `baseline_tables`, `baseline_rls_policies`, `baseline_grants`,
`baseline_seed` (versions horodatées `20261216211852` → `20261216212240`).

## Vérification de conformité (2026-12-16)

Comparaison fichier ↔ base en production par empreintes MD5 par table
(colonnes + défauts, contraintes, politiques RLS) :

- **colonnes** : 52/52 tables identiques (497 colonnes) ;
- **contraintes** : 52/52 tables identiques (248 contraintes, dont 116 clés étrangères) ;
- **politiques** : 52/52 tables identiques (76 politiques) ;
- re-vérification complète après les corrections ci-dessous : **156/156 empreintes
  identiques** fichier ↔ base ;
- syntaxe validée avec `pglast` (parser PostgreSQL) sur les 6 fichiers ;
- extensions, fonctions, triggers, index, grants et seed recopiés verbatim depuis les
  catalogues système (`pg_get_functiondef`, `pg_get_triggerdef`, `pg_get_constraintdef`, etc.).

## Corrections appliquées le 2026-12-16 (base + migrations)

Trois incohérences détectées lors de l'import ont été **corrigées dans la base Supabase
puis répercutées ici** :

1. `support_tickets.priority` : `DEFAULT 'NORMAL'` → `DEFAULT 'NORMALE'` (la contrainte
   CHECK n'accepte que `'BASSE'`, `'NORMALE'`, `'HAUTE'`, `'URGENTE'` — et le code Go
   écrit déjà `'NORMALE'`).
2. `inventory_consumptions.order_id` : ajout de la clé étrangère manquante
   `inventory_consumptions_order_id_fkey` → `wash_orders(id) ON DELETE CASCADE`
   (comme `wash_order_items.order_id`).
3. `inventory_consumptions.inventory_item_id` : ajout de la clé étrangère manquante
   `inventory_consumptions_inventory_item_id_fkey` → `inventory_items(id)`.

## Rôles

Aucun rôle Postgres personnalisé : la base utilise uniquement les rôles plateforme Supabase
(`anon`, `authenticated`, `service_role`, `postgres`, etc.). Les extensions plateforme
(`plpgsql`, `pg_stat_statements`, `supabase_vault`) ne sont pas gérées ici (fournies par la
plateforme).
