# IvoireWash ERP — API Go & Supabase

Le service Go requiert **Go 1.22+** (déclaré dans `go.mod`) et utilise `chi`, `database/sql` et `lib/pq`. Les tests du sandbox ont été exécutés avec Go 1.22.10 et Go 1.23.9. Le frontend/ERP Express complet est lancé séparément depuis la racine du dépôt.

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
| `SUPABASE_URL` | `https://slnebsvuynumpeflnlkd.supabase.co` pour le projet connecté ; utilisé pour les clés JWKS RS256/ES256. |
| `SUPABASE_JWT_SECRET` | Secret JWT Supabase legacy pour HS256 ; ne pas le remplacer par une clé `sb_publishable_` ou `sb_secret_`. Pour un projet asymétrique, configurer `SUPABASE_URL` et laisser le secret vide si aucun HS256 n’est utilisé. |
| `PORT` | Port HTTP, par défaut `8080`. Le service écoute sur `0.0.0.0`. |
| `CORS_ORIGINS` | Origines HTTPS autorisées, séparées par des virgules ; en production, ne pas utiliser `*`. |

Migrations, dans l’ordre : `001_init.sql`, `002_multi_tenant_and_ledger.sql`, `003_sms_planning_and_auth.sql`, `004_auth_rls_and_loyalty.sql`, `005_membership_claims.sql` dans `supabase/migrations/`. Le projet `erpLav` (`slnebsvuynumpeflnlkd`, `eu-west-2`, PostgreSQL 17) a reçu ces migrations ; leur historique et les 22 tables métier ont été vérifiés via le connecteur. Les index/trigger SMS, le grand livre append-only, les RLS SMS/planning, la clé fidélité multi-tenant et le trigger des rattachements ont aussi été vérifiés.

## Endpoints

- `GET /health` : liveness HTTP 200, sans dépendances.
- `GET /ready` : HTTP 200 si Auth configurée et PostgreSQL joignable ; HTTP 503 si une dépendance manque. Le service démarre même sans DB pour permettre le diagnostic.
- `GET/PUT /api/v1/sms/config`, `GET /api/v1/sms/logs`, `POST /api/v1/sms/send`.
- `GET/PUT /api/v1/planning/shifts`, `POST /api/v1/planning/rotate`, `GET/POST /api/v1/planning/leaves`, `PATCH /api/v1/planning/leaves/{id}`, `PATCH /api/v1/washers/{id}/role`.
- `PATCH /api/v1/orders/{id}/status` : le SMS simulé est déclenché à `FINITION` ou si `EN_LAVAGE` passe directement à `PRET_A_ENCAISSER` ; une seule tentative automatique par ticket/entreprise, journalisée dans PostgreSQL. Les renvois manuels restent possibles.
- Les endpoints historiques restent disponibles sous `/api/tickets` et `/api/tickets/{id}/checkout-cash`, protégés par JWT et isolés par entreprise/station.

Les routes métier ci-dessus requièrent `Authorization: Bearer <token Supabase>`, `X-Tenant-Id` et `X-Station-Id` si les claims ne les fournissent pas. `app_metadata.erp_role` doit être `SUPERADMIN`, `TENANT_ADMIN`, `STATION_MANAGER` ou `CASHIER`. Les identifiants d’entreprise/station doivent être les UUID PostgreSQL, et non les identifiants de démonstration. Le SMS est uniquement simulé localement ; aucun opérateur télécom n’est appelé.

## Rattachements Auth

Créer ou inviter les utilisateurs via Supabase Auth, puis rattacher leur UUID à l’entreprise/station via `erp_memberships`. Le trigger `005` renseigne automatiquement les claims `erp_role`, `tenant_id`, `station_id`, `station_ids` et les noms de l’entreprise/station dans `auth.users.raw_app_meta_data`. Il faut renouveler le jeton ou se reconnecter après modification. Exemple à exécuter depuis le SQL Editor en tant qu’administrateur, en remplaçant les UUID :

```sql
INSERT INTO public.erp_memberships (user_id, tenant_id, station_id, role)
VALUES ('UUID_UTILISATEUR', 'UUID_ENTREPRISE', 'UUID_STATION', 'STATION_MANAGER')
ON CONFLICT (user_id, tenant_id) DO UPDATE
SET station_id=EXCLUDED.station_id, role=EXCLUDED.role;
```

Pour plusieurs stations, renseigner `station_ids` (UUID de la même entreprise) ; `station_id` reste la station par défaut. Les utilisateurs sans rôle ERP reçoivent 403/401 selon le point d’entrée ; les en-têtes de profil sont ignorés en mode sécurisé.

## Déploiement et supervision

Aucun hébergement externe, domaine de production, mot de passe PostgreSQL, secret JWT ni destination d’alerte n’ont été fournis. Le service peut être lancé dans le sandbox, mais cela n’est pas un déploiement externe. Définir les secrets côté hébergement, déployer `go run ./cmd/server` (ou un binaire compilé), puis vérifier `/health` et `/ready` sur le domaine cible. Configurer un moniteur sur les deux endpoints (par exemple toutes les 60 s, alerte après 2 échecs ; `/ready` doit renvoyer 200) et une destination e-mail/webhook. Les sauvegardes quotidiennes/PITR doivent être vérifiées et activées dans le tableau Supabase selon le plan ; aucun outil de sauvegarde n’est disponible via le connecteur et aucune activation n’a été revendiquée. L’impression navigateur 58/80 mm et PDF existe ; un pont ESC/POS USB/Bluetooth est facultatif et n’est pas connecté.
