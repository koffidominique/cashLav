# Déploiement — API Go & alignement Supabase

Ce document décrit la mise en production de l'API Go (`backend-go/`) : injection des
secrets dans l'hébergement, CORS, proxy `/api` et alignement de la configuration
Auth Supabase (Site URL + Redirect URLs).

## 1. Secrets à injecter dans l'hébergement (jamais dans Git)

Définir ces variables dans le gestionnaire de secrets de l'hébergeur
(Railway/Fly/VPS systemd/Docker secrets, etc.) :

| Variable                          | Valeur                                                                                                  | Notes                                                                                           |
| --------------------------------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| `SUPABASE_DB_URL`                 | `postgresql://erp_api:<mot-de-passe>@db.slnebsvuynumpeflnlkd.supabase.co:5432/postgres?sslmode=require` | Utiliser le rôle `erp_api` créé par la migration 008 (NOBYPASSRLS). Ne pas utiliser `postgres`. |
| `SUPABASE_URL`                    | `https://slnebsvuynumpeflnlkd.supabase.co`                                                              | Auth + JWKS.                                                                                    |
| `SUPABASE_ANON_KEY`               | clé anon/publicable                                                                                     | Côté serveur uniquement pour les appels Auth.                                                   |
| `SUPABASE_JWT_SECRET`             | secret legacy HS256                                                                                     | Vide si le projet n'utilise que JWKS (RS256/ES256).                                             |
| `SUPABASE_AUTH_REDIRECT_URL`      | `https://<domaine-reel>/`                                                                               | Callback e-mail inscription/récupération.                                                       |
| `SUPABASE_ANON_KEY` / `AUTH_MODE` | `supabase`                                                                                              | Obligatoire ; le serveur refuse le mode démo.                                                   |
| `PORT`                            | `8080` (ou port fourni par l'hébergeur)                                                                 |                                                                                                 |
| `CORS_ORIGINS`                    | `https://<domaine-reel>`                                                                                | Liste séparée par des virgules. Ne jamais `*` en production.                                    |

Les valeurs présentes dans `.env` local (clé service-role, secret JWT, mot de passe
PostgreSQL) ne doivent **jamais** être copiées dans le dépôt ni dans le frontend.
`.env` est ignoré par Git ; vérifier avec `git status` avant tout commit.

## 2. CORS et proxy `/api`

- Le backend Go (`cmd/server/main.go`) lit `CORS_ORIGINS` ; sans la variable, il
  n'accepte que `localhost:3000/5173` (jamais `*`).
- Le frontend Vite (`vite.config.ts`) proxifie déjà `/api` vers `API_PROXY_TARGET`
  (`http://127.0.0.1:8080` par défaut) en dev et `vite preview`.
- En production, deux topologies supportées :
  1. **Même origine** (recommandé) : l'hébergeur sert le `dist/` et reverse-proxy
     `/api` vers le process Go (`PORT`). `CORS_ORIGINS` = domaine du site.
  2. **Origines séparées** : `CORS_ORIGINS` = URL exacte du frontend ; le frontend
     appelle `https://api.<domaine>/api/v1/...` directement.

## 3. Alignement Supabase Auth (dashboard > Authentication > URL Configuration)

État constaté : Site URL = `http://localhost:3000`, liste des Redirect URLs vide.

À définir :

- **Site URL** : `https://<domaine-reel>` (l'URL réellement servie en production).
- **Redirect URLs** (allowlist) :
  - `https://<domaine-reel>/`
  - `https://<domaine-reel>/auth/callback` (si utilisé par le frontend)
  - `http://localhost:5173/` (développement uniquement, à retirer plus tard)
- `SUPABASE_AUTH_REDIRECT_URL` côté API Go doit être identique à une URL de cette
  allowlist (`https://<domaine-reel>/`).

Après modification, les e-mails de confirmation/récupération pointent vers le bon
domaine et les parcours `signup`/`recover` de l'API repassent au vert
(`/api/v1/auth/config` → `emailActionsReady: true`).

## 4. Rôle PostgreSQL effectif et RLS (migration 008)

Constat de l'audit : `postgres` et `service_role` ont `BYPASSRLS` ; l'API Go ne
propageait pas de contexte tenant/station à chaque transaction.

Corrections apportées :

1. **Migration 008** crée un rôle `erp_api LOGIN NOBYPASSRLS` avec les droits
   DML sur `public` : `SUPABASE_DB_URL` doit utiliser ce rôle (section 1).
   Vérifier le rôle effectif au démarrage :
   `psql "$SUPABASE_DB_URL" -c "SELECT current_user, rolbypassrls;"` →
   `erp_api | f`.
2. **Backend Go** : `FeatureHandler.beginTxWithScope()` pose
   `set_config('app.tenant_id', ..., true)` et `set_config('app.station_id', ..., true)`
   dans **chaque transaction** (`BeginTx` remplacé partout dans `features.go`).
   Les fonctions `erp_claim_tenant_id()` / `erp_claim_station_id()` (migration 003)
   retombent sur ces réglages quand `auth.jwt()` est absent — c'est le cas de l'API Go.
3. **Les filtres explicites** `tenant_id=$n AND station_id=$n` sont conservés dans
   toutes les requêtes : ils restent la première barrière, RLS la seconde.
4. **Utilisateurs sans claim de station** : `Identity.Scope()` exige une station ;
   un token sans `station_id`/`station_ids` est refusé (`station requise`) sauf
   SuperAdmin. Les rôles limités à une station (`station_ids`) ne peuvent pas
   atteindre une station hors de leur liste (tests `repository`).

## 5. Tests d'isolation

`go test ./...` couvre désormais (package `repository`) :

- `TestCrossTenantScope` : rejet inter-entreprises et inter-stations, y compris via
  les en-têtes `X-Tenant-Id`/`X-Station-Id`.
- `TestScopedRequiresStation` / `TestScopedStationMembership` : utilisateurs sans
  claim de station refusés ; rôles multi-stations confinés à leur liste.
- `TestNoBypassRLSPolicies` : 008 active bien RLS sur les tables métier et crée
  `erp_api` en `NOBYPASSRLS`.

Après application de 008 sur Supabase, compléter par un test SQL réel :

```sql
SET ROLE erp_api;
SELECT set_config('app.tenant_id', '<uuid-tenant-A>', true);
SELECT count(*) FROM wash_tickets WHERE tenant_id = '<uuid-tenant-B>'; -- doit renvoyer 0
RESET ROLE;
```

## 6. Checklist de mise en ligne

1. `cd backend-go && go build ./... && go test ./...` ✔
2. Appliquer les migrations 006–009 sur Supabase (vérifier d'abord la dernière appliquée dans Dashboard > Database > Migrations ; 008 = rôle `erp_api` NOBYPASSRLS, 009 = plan STARTER technique d'onboarding).
3. Créer `erp_api` (008) + `ALTER ROLE erp_api PASSWORD '...'` ; utiliser ce rôle dans `SUPABASE_DB_URL`.
4. Injecter les secrets (section 1) dans l'hébergeur.
5. Déployer le binaire (`go build -o erp-api ./cmd/server`) ou `go run ./cmd/server` ; TLS terminé par l'hébergeur.
6. Aligner Site URL / Redirect URLs Supabase (section 3).
7. Vérifier `GET /health` (200) et `GET /ready` (200 avec DB+Auth) sur le domaine cible.
8. Monitorer les deux endpoints (60 s, alerte après 2 échecs) ; vérifier PITR Supabase.

## 7. CI (GitHub Actions)

`.github/workflows/ci.yml` exécute à chaque push/PR sur `main` :

- **Frontend** : `npm run lint` (tsc), `npm test` (tsx --test, 26 tests anti-régression), `npm run build` (PWA) + artefact `dist/`.
- **Backend Go** : `go vet ./...`, `go test ./...` (unitaires + intégration httptest : 401/403, CORS sans `*`, contrat espèces/FCFA), `go build ./...`.

Une PR ne peut fusionner qu'au vert ; le déploiement reste manuel (checklist ci-dessus).

## 8. Supervision & alertes (`scripts/monitor.sh`)

Sonde cron (1 min) qui vérifie `/health`, `/ready` et le frontend :

- **2 échecs consécutifs** → alerte `CRITICAL` sur `ALERT_WEBHOOK` (Slack/ntfy/Discord) ; évite les faux positifs réseau.
- **Récupération** notifiée une seule fois (`INFO ... rétabli`).
- Vérifie aussi que `SUPABASE_DB_URL` utilise bien `erp_api` (garde-fou BYPASSRLS).

Installation :

```cron
* * * * * BASE_URL=https://app.ivoirewash.ci API_URL=https://api.ivoirewash.ci \\
  ALERT_WEBHOOK=https://hooks.slack.com/services/... \\
  /opt/ivoirewash/scripts/monitor.sh >> /var/log/ivoirewash-monitor.log 2>&1
```

## 9. Sauvegardes & PITR

- **PITR Supabase** : actif côté projet (7 j sur Free/Pro) — à vérifier dans Dashboard > Database > Backups.
- **Copie logique indépendante quotidienne** : `scripts/backup_db.sh` (`pg_dump --format=custom`, rétention 30 j, checksum sha256). Protège contre la suppression du projet, la corruption propagée et la perte d'accès au compte.
- Test de restauration mensuel recommandé : restaurer le dernier `.dump` sur une base jetable et lancer `go test ./internal/repository` contre elle.

```cron
15 3 * * * /opt/ivoirewash/scripts/backup_db.sh >> /var/log/ivoirewash-backup.log 2>&1
```

Destination à chiffrer (LUKS local ou S3 SSE-KMS) ; ne jamais y copier les secrets de la section 1.
