# Phase 0 — Audit Architecture SaaS

## 1. Contexte

Deux backends coexistent actuellement :

| Backend | Langage | État | Rôle |
|---------|---------|------|------|
| `server.ts` | Express/TypeScript | Actif, porte 100 % de la logique métier ERP | Serveur applicatif principal (démarrage via `tsx server.ts`) |
| `backend-go/` | Go (chi, lib/pq) | Partiel, routes limitées (SMS, planning, tickets, caisse) | Squelette d'API Go non connecté au frontend |

Le frontend (React/Vite/Tailwind) appelle exclusivement l'API Express via `src/lib/api.ts`.

## 2. Routes Express inventoriées (`server.ts`)

### Auth
- `POST /api/v1/auth/login` — login email/password via Supabase
- `POST /api/v1/auth/refresh` — refresh token
- `POST /api/v1/auth/logout` — déconnexion
- `GET /api/v1/auth/session` — session courante
- `GET /api/v1/auth/config` — mode d'auth (demo/supabase)

### Workspace & analytics
- `GET /api/v1/workspace` — snapshot complet (tenant, plan, stations, bays, packages, options, washers, tickets, caisse, inventaire, clients, SMS, planning, congés)
- `GET /api/v1/analytics/overview` — KPI, séries, mix catégories, leaderboard laveurs, comparaison stations

### Stations
- `POST /api/v1/stations` — création (respecte `maxStations` du plan)
- `PATCH /api/v1/settings/company` — infos entreprise + station
- `POST /api/v1/settings/bays` — création baie
- `PATCH /api/v1/settings/bays/:id` — modification baie
- `PUT /api/v1/settings/tariffs` — grille tarifaire + commissions (TENANT_ADMIN/SUPERADMIN uniquement)

### Commandes (wash orders)
- `POST /api/v1/orders` — création avec clé d'idempotence, prix entiers FCFA, fidélité 10ème lavage gratuit
- `PATCH /api/v1/orders/:id/status` — transitions d'état (machine à états stricte), envoi SMS auto, libération baie/laveur

### Caisse (espèces uniquement)
- `POST /api/v1/cash/open` — ouverture session, écriture OPENING_FLOAT
- `POST /api/v1/cash/payments` — encaissement irréversible, déduction stock idempotente, mise à jour fidélité
- `POST /api/v1/cash/refunds` — remboursement compensatoire (jamais de suppression d'écriture originale)
- `POST /api/v1/cash/expenses` — dépense sortante
- `POST /api/v1/cash/washer-payouts` — commissions/avances laveurs
- `POST /api/v1/cash/close` — clôture Z avec comptage par coupures FCFA
- `GET /api/v1/cash/closures-history` — historique clôtures avec filtres

### Équipes & planning
- `POST /api/v1/washers` — création laveur
- `PATCH /api/v1/washers/:id/status` — statut
- `PATCH /api/v1/washers/:id/role` — rôle/rotation (MANAGER+)
- `GET /api/v1/planning/shifts` — liste créneaux
- `PUT /api/v1/planning/shifts` — upsert créneau
- `POST /api/v1/planning/rotate` — génération rotation hebdo
- `POST /api/v1/planning/leaves` — demande congé
- `PATCH /api/v1/planning/leaves/:id` — validation/refus

### Stocks
- `POST /api/v1/inventory/:id/restock` — réapprovisionnement
- `POST /api/v1/inventory/:id/consume` — consommation
- `PATCH /api/v1/inventory/:id/threshold` — seuil critique

### SMS (Côte d'Ivoire)
- `GET/PUT /api/v1/sms/config` — configuration passerelle (Orange, MTN, Moov, L'Africaine Mobile)
- `GET /api/v1/sms/logs` — journaux SMS (60 derniers)
- `POST /api/v1/sms/send` — envoi manuel ou test passerelle

### SuperAdmin (mélangé dans le même serveur)
- `GET /api/v1/superadmin/overview` — stats globales (entreprises, stations, abonnements, paiements, audit)
- `PUT /api/v1/superadmin/plans/:code` — mise à jour prix/entitlements d'un plan
- `POST /api/v1/superadmin/tenants` — création entreprise + station initiale
- `PATCH /api/v1/superadmin/tenants/:id/status` — activation/suspension
- `PATCH /api/v1/superadmin/tenants/:id/plan` — changement de plan
- `POST /api/v1/superadmin/subscription-payments` — enregistrement paiement manuel

### Divers
- `GET /health`, `GET /ready`, `GET /api/v1/version`
- `GET /api/v1/events` — SSE isolé par tenant
- `POST /api/v1/reset-demo` — réinitialisation état démo (désactivé en mode supabase)

## 3. Backend Go actuel (`backend-go/`)

**Implémenté :**
- `cmd/server/main.go` — serveur HTTP, CORS, health/ready, routes `/api/v1` protégées par JWT
- `internal/auth/jwt.go` — vérificateur JWT (HS256/RS256/ES256), extraction Identity (role, tenant_id, station_id, station_ids), scope multi-station
- `internal/domain/erp.go` — types métier, transitions d'état des tickets
- `internal/domain/ledger.go` — grand livre immuable, soldes, validation remboursements, entitlements (maxStations)
- `internal/domain/features.go` — numéros CI, formatage FCFA, rendu SMS, fenêtres de planning
- `internal/repository/supabase_repo.go` — requêtes SQL (tickets, bays, packages, caisse, clients, stock)
- `internal/service/carwash_service.go` — CreateTicket + CheckoutCash
- `internal/handlers/features.go` — SMS (config/logs/send), planning (shifts/rotate/leaves/review), order status, washer role
- `internal/handlers/http_handlers.go` — legacy routes `/api/tickets`, `/api/tickets/{id}/checkout-cash`

**Migrations 001–005 :**
- `001_init.sql` — wash_bays, washers, service_packages, customers_loyalty, wash_tickets, cash_sessions, cash_expenses, inventory_items
- `002_multi_tenant_and_ledger.sql` — subscription_plans, tenants, stations, subscriptions, subscription_payments, cash_ledger_entries (append-only + trigger), inventory_consumptions, idempotency_records, audit_logs, RLS
- `003_sms_planning_and_auth.sql` — tenant_id/station_id sur tables métier, erp_memberships, sms_gateway_configs, sms_message_logs, weekly_shift_assignments, staff_leave_requests, claims SQL
- `004_auth_rls_and_loyalty.sql` — multi-tenant loyalty, RLS sur tenants/stations/loyalty
- `005_membership_claims.sql` — station_ids, trigger de sync claims Supabase Auth

**Manquant côté Go (à migrer depuis Express) :**
- Workspace snapshot agrégé
- Créations stations, clients, véhicules, catégories
- Catalogue prestations (service_packages existe mais pas d'API CRUD complète)
- SuperAdmin complet (requests, plans versionnés, support tickets, audit)
- Workflow d'abonnement (DRAFT/PENDING_REVIEW/APPROVED/ACTIVE/EXPIRED/SUSPENDED/REJECTED/CANCELLED)
- RBAC dynamique (roles/permissions/user_roles/role_permissions/user_permission_overrides/permission_audit_logs)
- Caisse complète (open/pay/refund/expense/washer-payouts/close/history)
- Inventaire complet

## 4. Données de l'état en mémoire Express (`src/server/store.ts`)

Deux locataires de démo :
- `tenant-lagunes` — 5 stations (Cocody, Marcory, Yopougon, Plateau, Abobo), plan STARTER
- `tenant-bouake` — 1 station, plan STARTER

Plans actuels : STARTER, BUSINESS, ENTERPRISE (à remplacer par STARTER/PRO).

Rôles actuels : SUPERADMIN, TENANT_ADMIN, STATION_MANAGER, CASHIER (à adapter vers OWNER/MANAGER + SuperAdmin).

## 5. Écart avec le modèle SaaS cible (INSTRUCTIONS.md)

| Élément | État actuel | Cible |
|---------|-------------|-------|
| Backend unique | 2 backends (Express + Go partiel) | Go uniquement |
| Auth | Demo + Supabase JWT partiel | Supabase Auth réel + JWT backend Go |
| Espaces | Mélangé (même onglet) | /app (client) + /admin (SuperAdmin) séparés |
| Rôles | SUPERADMIN/TENANT_ADMIN/STATION_MANAGER/CASHIER | OWNER/MANAGER (client) + SUPERADMIN (plateforme) |
| RBAC | Rôles statiques en dur | RBAC dynamique en base (roles, permissions, overrides) |
| Plans | STARTER/BUSINESS/ENTERPRISE | STARTER (10 000 FCFA) / PRO (20 000 FCFA) |
| Abonnements | Actif/Suspendu simple | Workflow DRAFT→PENDING_REVIEW→APPROVED→ACTIVE… |
| SuperAdmin | APIs dans le même serveur, pas d'interface dédiée | Console indépendante /admin |
| RLS | Partiel (stations, ledger, consumptions, idempotency) | Toutes tables métier, isolation stricte |
| Frontend | Appelle Express | Doit appeler API Go |

## 6. Décisions d'architecture

1. ~~**Supprimer `server.ts`** et toutes les dépendances Express~~ ✅ **FAIT** : `server.ts` et les dépendances Express ont été retirés ; backend unique en Go. `src/server/*` subsiste uniquement comme socle de tests unitaires (aucun import applicatif).
2. **Conserver `backend-go`** comme unique backend. Enrichir avec toutes les routes Express migrées.
3. **Base de données** : PostgreSQL (Supabase) via migrations versionnées. L'état en fichier `.data/` disparaît.
4. **Auth** : Supabase Auth + JWT vérifié par le backend Go. Rôles/tenant/station dans `app_metadata` du JWT.
5. **Séparation** : `/app` pour clients (OWNER/MANAGER), `/admin` pour SuperAdmin. Backend vérifie les permissions sur chaque requête.
6. **Plans** : STARTER (1 station, 1 OWNER, 1 MANAGER, 5 laveurs) et PRO (3 stations, 1 OWNER, 5 MANAGER, 20 laveurs).
7. **Paiements** : espèces uniquement pour les clients ; abonnements validés manuellement par le SuperAdmin.

## 7. Plan de migration (Phase 2)

1. Inventorier chaque route Express → associer au service métier Go
2. Implémenter les handlers Go manquants (workspace, stations CRUD, clients, véhicules, catégories, services, caisse complète, superadmin)
3. Ajouter les tables RBAC et abonnement via nouvelles migrations
4. Écrire les tests Go pour chaque domaine
5. Basculer le frontend `src/lib/api.ts` vers l'API Go
6. Vérifier par les tests de régression existants (`tests/`)
7. Supprimer définitivement `server.ts`