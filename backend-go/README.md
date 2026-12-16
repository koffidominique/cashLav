# IvoireWash ERP — API Go & Supabase

Le service Go requiert **Go 1.22+** (déclaré dans `go.mod`) et utilise `chi`, `database/sql` et `lib/pq`. Les tests Go doivent être exécutés avec `go test ./...` dans un environnement où Go est installé ; Go n’est pas disponible dans ce sandbox. Le frontend/ERP Express complet est lancé séparément depuis la racine du dépôt.

## Démarrage et tests

```bash
cd backend-go
go mod tidy
go test ./...
go run ./cmd/server
```

Variables à définir dans le gestionnaire de secrets de l’hébergement, jamais dans Git ni dans le chat :

| Variable | Usage |
| --- | --- |
| `SUPABASE_DB_URL` | URL PostgreSQL Supabase, avec identifiants fournis par le propriétaire du projet ; utiliser SSL (`sslmode=require`) et le pooler si nécessaire. |
| `SUPABASE_URL` | URL du projet Supabase ; utilisée pour l'Auth et les clés JWKS RS256/ES256. |
| `SUPABASE_ANON_KEY` | Clé publique Supabase côté serveur pour les appels Auth. Ne jamais mettre une clé secrète/service-role dans le frontend. |
| `SUPABASE_AUTH_REDIRECT_URL` | Callback e-mail fixe pour l'inscription et la récupération ; doit aussi figurer dans la Redirect URL allowlist Supabase. |
| `AUTH_MODE` | `supabase` requis ; le serveur force ce mode et le client refuse toute réponse `demo` afin de ne jamais afficher l’espace d’exemple comme solution de repli. |
| `SUPABASE_JWT_SECRET` | Secret JWT Supabase legacy pour HS256 ; ne pas le remplacer par une clé `sb_publishable_` ou `sb_secret_`. Pour un projet asymétrique, configurer `SUPABASE_URL` et laisser le secret vide si aucun HS256 n’est utilisé. |
| `PORT` | Port HTTP, par défaut `8080`. Le service écoute sur `0.0.0.0`. |
| `CORS_ORIGINS` | Origines HTTPS autorisées, séparées par des virgules ; en production, ne pas utiliser `*`. |

Migrations locales : `001_init.sql` à `009_signup_starter_plan.sql`, à examiner et appliquer dans l’ordre. `006`–`008` ajoutent le RBAC, le domaine métier et les overrides tarifaires ; `009` crée un forfait de base STARTER sans frais, limité à une station et un utilisateur, avec les options avancées désactivées. Le prix et les limites de ce forfait sont une hypothèse technique à confirmer avant production. Un audit **en lecture seule** du projet `erpLav` (`slnebsvuynumpeflnlkd`, PostgreSQL 17) a confirmé que l’historique s’arrête actuellement à `005_membership_claims`; `006`–`009` ne sont donc pas encore présentes sur le projet. Aucune migration n’a été exécutée pendant cette passe.

### Rôle PostgreSQL et RLS

Le backend utilise `SUPABASE_DB_URL` avec `database/sql`. La migration `008` crée désormais un rôle dédié `erp_api LOGIN NOBYPASSRLS` : c'est ce rôle qui doit être utilisé dans `SUPABASE_DB_URL` (`postgres` et `service_role` ont `BYPASSRLS` et contournent RLS). Vérifier le rôle effectif : `SELECT current_user, rolbypassrls;` → `erp_api | f`.

L'API propage maintenant le périmètre tenant/station : `FeatureHandler.beginTxWithScope()` pose `set_config('app.tenant_id', …, true)` / `set_config('app.station_id', …, true)` dans chaque transaction (les fonctions `erp_claim_tenant_id()`/`erp_claim_station_id` retombent dessus). Les filtres explicites `tenant_id`/`station_id` restent dans toutes les requêtes et ne doivent pas être retirés. Tests d'isolation : `internal/repository/isolation_test.go` et `supabase_repo_test.go` (inter-entreprises, inter-stations, utilisateurs sans claim de station, rôles multi-stations confinés à leur liste, RLS réellement activée par 008).

## Endpoints

- `GET /health` : liveness HTTP 200, sans dépendances.
- `GET /ready` : HTTP 200 si Auth configurée et PostgreSQL joignable ; HTTP 503 si une dépendance manque. Le service démarre même sans DB pour permettre le diagnostic.
- `GET/PUT /api/v1/sms/config`, `GET /api/v1/sms/logs`, `POST /api/v1/sms/send`.
- `GET/PUT /api/v1/planning/shifts`, `POST /api/v1/planning/rotate`, `GET/POST /api/v1/planning/leaves`, `PATCH /api/v1/planning/leaves/{id}`, `PATCH /api/v1/washers/{id}/role`.
- `PATCH /api/v1/orders/{id}/status` : le SMS simulé est déclenché à `FINITION` ou si `EN_LAVAGE` passe directement à `PRET_A_ENCAISSER` ; une seule tentative automatique par ticket/entreprise, journalisée dans PostgreSQL. Les renvois manuels restent possibles.
- Les endpoints historiques restent disponibles sous `/api/tickets` et `/api/tickets/{id}/checkout-cash`, protégés par JWT et isolés par entreprise/station.

Les routes métier ci-dessus requièrent `Authorization: Bearer <token Supabase>`, `X-Tenant-Id` et `X-Station-Id` si les claims ne les fournissent pas. `app_metadata.erp_role` doit être `SUPERADMIN`, `TENANT_ADMIN`, `STATION_MANAGER` ou `CASHIER`. Les identifiants d’entreprise/station doivent être les UUID PostgreSQL, et non les identifiants de démonstration. Le SMS est uniquement simulé localement ; aucun opérateur télécom n’est appelé.

## Rattachements Auth

Les routes `POST /api/v1/auth/signup` et `POST /api/v1/auth/recover` délèguent à Supabase Auth avec le callback serveur fixe `SUPABASE_AUTH_REDIRECT_URL`; `POST /api/v1/auth/password` applique un nouveau mot de passe à un jeton de récupération valide. Les réponses de récupération ne révèlent pas si une adresse est enregistrée. Le callback doit être autorisé dans les réglages Auth de Supabase avant d'activer ces parcours.

Après confirmation de l'e-mail, `POST /api/v1/auth/onboarding` exige les jetons d'accès et de rafraîchissement Supabase. Il vérifie le compte confirmé sans consommer d'abord le jeton de rafraîchissement, crée l'entreprise et la première station (commune, adresse et téléphone facultatif) dans une transaction, puis rattache le propriétaire comme `TENANT_ADMIN` dans `erp_memberships`. Le trigger `005` synchronise les claims et l'API renouvelle ensuite la session avant de la renvoyer. La création n'accepte qu'un compte sans rattachement ERP existant; elle ne permet pas de rejoindre arbitrairement une autre entreprise. Le forfait `STARTER` doit exister (migration `009`). Les tables complémentaires `user_profiles`, `tenant_members`, `station_memberships` et `station_settings` sont initialisées seulement si elles existent (`006`). L'API Go utilise un accès PostgreSQL privilégié pour ces écritures ; le rôle effectif de `SUPABASE_DB_URL` doit être vérifié et les filtres tenant/station côté API restent indispensables.

Pour un rattachement administratif manuel, créer ou inviter l'utilisateur via Supabase Auth puis rattacher son UUID via `erp_memberships`. Le trigger `005` renseigne automatiquement les claims `erp_role`, `tenant_id`, `station_id`, `station_ids` et les noms de l’entreprise/station dans `auth.users.raw_app_meta_data`. Il faut renouveler le jeton ou se reconnecter après modification. Exemple à exécuter depuis le SQL Editor en tant qu’administrateur, en remplaçant les UUID :

```sql
INSERT INTO public.erp_memberships (user_id, tenant_id, station_id, role)
VALUES ('UUID_UTILISATEUR', 'UUID_ENTREPRISE', 'UUID_STATION', 'STATION_MANAGER')
ON CONFLICT (user_id, tenant_id) DO UPDATE
SET station_id=EXCLUDED.station_id, role=EXCLUDED.role;
```

Pour plusieurs stations, renseigner `station_ids` (UUID de la même entreprise) ; `station_id` reste la station par défaut. Les utilisateurs sans rôle ERP reçoivent 403/401 selon le point d’entrée ; les en-têtes de profil sont ignorés en mode sécurisé.

## Déploiement et supervision

Aucun hébergement externe, domaine de production, mot de passe PostgreSQL, secret JWT ni destination d’alerte n’ont été fournis. Le service peut être lancé dans le sandbox, mais cela n’est pas un déploiement externe. Définir les secrets côté hébergement, déployer `go run ./cmd/server` (ou un binaire compilé), puis vérifier `/health` et `/ready` sur le domaine cible. Configurer un moniteur sur les deux endpoints (par exemple toutes les 60 s, alerte après 2 échecs ; `/ready` doit renvoyer 200) et une destination e-mail/webhook. Les sauvegardes quotidiennes/PITR doivent être vérifiées et activées dans le tableau Supabase selon le plan ; aucun outil de sauvegarde n’est disponible via le connecteur et aucune activation n’a été revendiquée. L’impression navigateur 58/80 mm et PDF existe ; un pont ESC/POS USB/Bluetooth est facultatif et n’est pas connecté.
