# Phase 0 — Plan de Migration Backend Go

> **⚠️ Statut (mise à jour) : ce document est un plan historique.** La migration est
> **terminée** : `server.ts` et les dépendances Express ont été supprimés du dépôt,
> le backend unique est en Go (`backend-go/`), le frontend n'appelle que `/api/v1`
> du service Go, et les migrations livrées vont de 001 à 009 (006 RBAC/souscriptions,
> 008 `erp_api NOBYPASSRLS` + RLS, 009 plan STARTER technique). Ce plan est conservé
> pour tracer les décisions ; les tableaux « À créer » ci-dessous sont tous « Implémenté ».

## 1. Principe

Le backend métier doit être **exclusivement en Go** (INSTRUCTIONS.md §12). Le serveur Express (`server.ts`) ne doit plus porter de logique métier en production. La migration est **progressive** : chaque route Express est inventoriée, associée à un service métier, réimplémentée en Go, testée, puis le frontend est basculé vers l'API Go avant suppression d'Express.

Deux backends ne doivent jamais écrire simultanément dans les mêmes données métier sans stratégie de cohérence documentée.

## 2. Inventaire des routes Express → handlers Go cibles

### Auth (à implémenter en Go)
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| POST /api/v1/auth/login | `POST /api/v1/auth/login` | À créer (Supabase password grant) |
| POST /api/v1/auth/refresh | `POST /api/v1/auth/refresh` | À créer |
| POST /api/v1/auth/logout | `POST /api/v1/auth/logout` | À créer |
| GET /api/v1/auth/session | `GET /api/v1/auth/session` | À créer |
| GET /api/v1/auth/config | `GET /api/v1/auth/config` | À créer |

### Workspace & analytics
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| GET /api/v1/workspace | `GET /api/v1/workspace` | À créer (agrégation multi-tables) |
| GET /api/v1/analytics/overview | `GET /api/v1/analytics/overview` | À créer (calculs depuis ledger) |

### Stations & paramètres
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| POST /api/v1/stations | `POST /api/v1/stations` | À créer (entitlements maxStations) |
| PATCH /api/v1/settings/company | `PATCH /api/v1/settings/company` | À créer |
| POST /api/v1/settings/bays | `POST /api/v1/settings/bays` | À créer |
| PATCH /api/v1/settings/bays/:id | `PATCH /api/v1/settings/bays/:id` | À créer |
| PUT /api/v1/settings/tariffs | `PUT /api/v1/settings/tariffs` | À créer |

### Commandes
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| POST /api/v1/orders | `POST /api/v1/orders` | À créer (idempotence, prix FCFA, fidélité) |
| PATCH /api/v1/orders/:id/status | `PATCH /api/v1/orders/:id/status` | Partiel (handlers/features.go OrderStatus) |

### Caisse
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| POST /api/v1/cash/open | `POST /api/v1/cash/open` | À créer |
| POST /api/v1/cash/payments | `POST /api/v1/cash/payments` | À créer |
| POST /api/v1/cash/refunds | `POST /api/v1/cash/refunds` | À créer |
| POST /api/v1/cash/expenses | `POST /api/v1/cash/expenses` | À créer |
| POST /api/v1/cash/washer-payouts | `POST /api/v1/cash/washer-payouts` | À créer |
| POST /api/v1/cash/close | `POST /api/v1/cash/close` | À créer |
| GET /api/v1/cash/closures-history | `GET /api/v1/cash/closures-history` | À créer |

### Équipes & planning
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| POST /api/v1/washers | `POST /api/v1/washers` | À créer |
| PATCH /api/v1/washers/:id/status | `PATCH /api/v1/washers/:id/status` | À créer |
| PATCH /api/v1/washers/:id/role | `PATCH /api/v1/washers/:id/role` | Partiel (handlers/features.go Role) |
| GET /api/v1/planning/shifts | `GET /api/v1/planning/shifts` | Partiel (handlers/features.go Shifts) |
| PUT /api/v1/planning/shifts | `PUT /api/v1/planning/shifts` | Partiel (handlers/features.go Shift) |
| POST /api/v1/planning/rotate | `POST /api/v1/planning/rotate` | Partiel (handlers/features.go Rotate) |
| POST /api/v1/planning/leaves | `POST /api/v1/planning/leaves` | Partiel (handlers/features.go Leave) |
| PATCH /api/v1/planning/leaves/:id | `PATCH /api/v1/planning/leaves/:id` | Partiel (handlers/features.go Review) |

### Stocks
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| POST /api/v1/inventory/:id/restock | `POST /api/v1/inventory/:id/restock` | À créer |
| POST /api/v1/inventory/:id/consume | `POST /api/v1/inventory/:id/consume` | À créer |
| PATCH /api/v1/inventory/:id/threshold | `PATCH /api/v1/inventory/:id/threshold` | À créer |

### SMS
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| GET /api/v1/sms/config | `GET /api/v1/sms/config` | Partiel (handlers/features.go Config) |
| PUT /api/v1/sms/config | `PUT /api/v1/sms/config` | Partiel (handlers/features.go Config) |
| GET /api/v1/sms/logs | `GET /api/v1/sms/logs` | Partiel (handlers/features.go Logs) |
| POST /api/v1/sms/send | `POST /api/v1/sms/send` | Partiel (handlers/features.go Send) |

### SuperAdmin
| Route Express | Handler Go | Statut |
|---------------|------------|--------|
| GET /api/v1/superadmin/overview | `GET /api/v1/admin/overview` | À créer |
| PUT /api/v1/superadmin/plans/:code | `PUT /api/v1/admin/plans/:code` | À créer |
| POST /api/v1/superadmin/tenants | `POST /api/v1/admin/tenants` | À créer |
| PATCH /api/v1/superadmin/tenants/:id/status | `PATCH /api/v1/admin/tenants/:id/status` | À créer |
| PATCH /api/v1/superadmin/tenants/:id/plan | `PATCH /api/v1/admin/tenants/:id/plan` | À créer |
| POST /api/v1/superadmin/subscription-payments | `POST /api/v1/admin/subscriptions/payments` | À créer |
| GET /api/v1/admin/subscription-requests | Nouvelle | À créer (workflow souscription) |
| POST /api/v1/admin/subscription-requests/:id/approve | Nouvelle | À créer |
| POST /api/v1/admin/subscription-requests/:id/reject | Nouvelle | À créer |
| GET /api/v1/admin/support/tickets | Nouvelle | À créer |
| POST /api/v1/admin/support/tickets/:id/messages | Nouvelle | À créer |

### Legacy routes Go déjà existantes
- `GET /health`, `GET /ready` — implémenté
- `GET /api/health` — implémenté
- `POST /api/tickets` (legacy) — implémenté (ERPHandler.CreateTicket)
- `POST /api/tickets/{id}/checkout-cash` (legacy) — implémenté (ERPHandler.CheckoutCash)

## 3. Structure cible du backend Go

```
backend-go/
  cmd/server/main.go          # Point d'entrée, routeur chi, CORS, health/ready
  internal/auth/
    jwt.go                    # Vérificateur JWT Supabase (existant)
    middleware.go             # Middleware auth + scope tenant/station
    rbac.go                   # Moteur RBAC (chargement permissions effectives)
  internal/domain/
    erp.go                    # Types métier + transitions (existant)
    ledger.go                 # Grand livre immuable + entitlements (existant)
    features.go               # Utilitaires CI (existant)
    subscription.go           # États et workflow abonnement (à créer)
    rbac.go                   # Modèle rôles/permissions (à créer)
  internal/repository/
    supabase_repo.go          # Requêtes SQL (existant, à étendre)
  internal/service/
    carwash_service.go        # CreateTicket, CheckoutCash (existant)
    station_service.go        # CRUD stations (à créer)
    order_service.go          # Commandes (à créer)
    cash_service.go           # Caisse complète (à créer)
    washer_service.go         # Équipes (à créer)
    planning_service.go       # Planning (à créer)
    inventory_service.go      # Stocks (à créer)
    sms_service.go            # SMS (à créer)
    subscription_service.go   # Abonnements (à créer)
    superadmin_service.go     # SuperAdmin (à créer)
    rbac_service.go           # Moteur RBAC (à créer)
  internal/handlers/
    features.go               # SMS, planning, order status (existant)
    http_handlers.go          # Legacy tickets (existant)
    auth_handlers.go          # Auth (à créer)
    station_handlers.go       # Stations (à créer)
    order_handlers.go         # Commandes (à créer)
    cash_handlers.go          # Caisse (à créer)
    washer_handlers.go        # Équipes (à créer)
    inventory_handlers.go     # Stocks (à créer)
    sms_handlers.go           # SMS (à créer)
    subscription_handlers.go  # Abonnements (à créer)
    superadmin_handlers.go    # SuperAdmin (à créer)
    rbac_handlers.go          # RBAC (à créer)
  supabase/migrations/
    001_init.sql → 005_*.sql  # Existant
    006_rbac_subscriptions.sql    # Livré : RBAC, rôles, permissions, plans STARTER/PRO, demandes
    007_business_domain.sql       # Livré : customers, vehicles, services, wash_orders, support…
    008_tariff_isolation_and_operation_rls.sql  # Livré : erp_api NOBYPASSRLS + RLS opérationnelle
    009_signup_starter_plan.sql   # Livré : plan STARTER « Découverte » gratuit (onboarding)
```

## 4. Sécurité — règles non négociables

1. **JWT vérifié côté serveur** sur chaque requête `/api/v1`. Jamais de rôle/tenant/station accepté depuis des en-têtes non vérifiés.
2. **RLS sur toutes les tables métier** exposées aux clients. Isolation stricte par `tenant_id` via `SET LOCAL app.tenant_id`.
3. **SuperAdmin séparé** : routes `/api/v1/admin/*` vérifient le rôle `SUPERADMIN` dans le JWT. Aucun OWNER/MANAGER ne peut y accéder.
4. **Pas d'inscription publique SuperAdmin**, pas de promotion OWNER → SUPERADMIN.
5. **Grand livre immuable** : trigger d'interdiction UPDATE/DELETE sur `cash_ledger_entries` (déjà en place).
6. **Idempotence** : `UNIQUE (tenant_id, idempotency_key)` sur `idempotency_records` et `cash_ledger_entries`.
7. **Entitlements appliqués côté serveur** : vérification maxStations, maxManagers, maxWashers avant chaque création.
8. **Paiements espèces uniquement** pour les clients. Aucun paiement en ligne/mobile money.

## 5. Ordre d'implémentation (Phase 2)

1. **Semaine 1** : Auth Go (login, refresh, logout, session, config) + middleware RBAC basique.
2. **Semaine 2** : Workspace snapshot + analytics (agrégation depuis ledger).
3. **Semaine 3** : Stations, paramètres (company, bays, tarifs), commandes (création + transitions).
4. **Semaine 4** : Caisse complète (open, payments, refunds, expenses, washer-payouts, close, history).
5. **Semaine 5** : Équipes (washers), planning (shifts, rotate, leaves), stocks (restock, consume, threshold).
6. **Semaine 6** : SMS (config, logs, send).
7. **Semaine 7** : RBAC dynamique (tables, moteur, handlers).
8. **Semaine 8** : Abonnements (plans STARTER/PRO, workflow souscription, états étendus).
9. **Semaine 9** : SuperAdmin (overview, tenants, subscription-requests, plans, support).
10. **Semaine 10** : Bascule frontend `src/lib/api.ts` vers API Go + tests de régression.
11. ~~Semaine 11 : Suppression de `server.ts` et des dépendances Express~~ ✅ **FAIT**

## 6. Critères d'acceptation par phase

À la fin de chaque phase (INSTRUCTIONS.md §19) :
- Compiler (`go build ./...`)
- Tester (`go test ./...`)
- Vérifier les migrations (applicables sur base propre)
- Vérifier les permissions (RBAC sur chaque route)
- Vérifier les interfaces (frontend appelle Go)
- Vérifier les scénarios anti-régression (tests existants `tests/`)
- Documenter les résultats
- Mettre à jour `docs/implementation_status.md`

Jamais une phase critique en PASSED avec des tests en échec.

## 7. Tests à maintenir

Tests Go existants :
- `internal/auth/jwt_test.go` — signature, expiration, scope, rôle invalide
- `internal/domain/erp_test.go` — solde ledger, validation remboursement, entitlements stations
- `internal/domain/features_test.go` — numéros CI, formatage FCFA, rendu SMS, planning, transitions

Tests à ajouter :
- Tests d'intégration pour chaque handler (auth, stations, commandes, caisse, superadmin, RBAC)
- Tests RLS (isolation inter-tenant impossible)
- Tests d'entitlements (limite stations STARTER/PRO)
- Tests anti-régression (scénarios OWNER/MANAGER du §18 INSTRUCTIONS.md)