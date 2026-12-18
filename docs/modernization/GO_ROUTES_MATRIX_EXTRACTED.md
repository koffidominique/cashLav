# Matrice extraite : 91 anciennes routes Go et contrats

*Source : `docs/modernization/API_INVENTORY.md` — Inventaire initial (décembre 2026)*
*Statut : Extrait à des fins d'audit et planification migration Node « expand-and-contract ».*
*Note : Le backend Go originel n'est plus dans ce dépôt (directory `backend-go` supprimé).*

## Catégories (91 routes au total)

| Code | Nom | Nb routes |
|------|-----|-----------|
| **Auth** | `/api/v1/auth` | 9 |
| **App** | `/api/v1/app` | 66 |
| **Admin** | `/api/v1/admin` | 16 |
| **Node** | Nouvelles routes migrées | 4 |

---

### 1. Auth (9 routes – ⚠️ non sûres)

- GET `/config`
- POST `/login`, `/signup`, `/refresh`, `/onboarding`, `/logout`, `/recover`, `/password`
- GET `/session`

### 2. App (66 routes – principales)

#### Workflow & analytique
- GET `/workspace`, `/analytics/overview`, `/events`
- GET/PUT `/sms/config`, `/sms/logs`, POST `/sms/send`

#### Planning/absences
- GET/PUT `/planning/shifts`, POST `/planning/rotate`, POST/GET `/planning/leaves`, PATCH `/planning/leaves/{id}`

#### Laveurs
- PATCH `/washers/{id}/role`, POST `/washers`

#### Stations/baies
- POST `/stations`, PATCH `/bays/{id}`

#### Tickets
- POST `/orders`, PATCH `/orders/{id}/status`

#### Stocks/inventaire
- POST `/inventory`, PATCH `/inventory/{id}/restock`, `/inventory/{id}/consume`, `/inventory/{id}/threshold`, DELETE `/inventory/{id}`

#### Membres/RBAC
- GET/POST `/members`, PATCH `/members/{id}`, GET `/permissions`, GET/POST `/roles`, PATCH `/members/{id}/permissions`

#### Catégories véhicules
- GET/POST `/vehicle-categories`, PATCH `/vehicle-categories/{id}`

#### Services
- GET/POST `/services`, PATCH `/services/{id}`

#### Clients
- GET/POST `/customers`, PATCH `/customers/{id}`

#### Véhicules
- GET/POST `/vehicles`, PATCH `/vehicles/{id}`

#### Wash Orders/CRM
- GET/POST `/wash-orders`, PATCH `/wash-orders/{id}`

#### Abonnements
- GET `/subscription`, POST `/subscription/requests`, `/subscription/renewal-requests`, `/subscription/upgrade-requests`

#### Support tenant
- POST/GET `/support/tickets`

### 3. Admin (16 routes – derrière SUPERADMIN, JWT non fiable)

#### Vue d'ensemble
- GET `/overview`, `/tenants`, `/plans`, `/subscription-requests`, `/support/tickets`

#### Opérations tenants
- POST `/tenants`, PATCH `/tenants/{id}/status`, `/tenants/{id}/plan`, `/subscriptions/{id}/plan`

#### Opérations abonnement/paiement
- POST `/subscription-payments`, PATCH `/subscription-requests/{id}/approve`, `/subscription-requests/{id}/reject`, PUT `/plans/{code}`

#### Messages ticket support
- POST `/support/tickets/{id}/messages`

### 4. Nouvelles routes Node (4 routes – fondation)

- GET `/health`, `/ready`
- GET `/api/v1/auth/identity` (JWT Neon)
- GET `/api/v1/auth/session` (memberships/stations/permissions)

---

## Consommateurs frontend (via `src/lib/api.ts`)

- Membres/permissions, Services, Clients, Véhicules, Wash Orders
- Abonnements, Support, SMS, Planification, Laveurs, Stations/Baies
- Inventaire/Stocks, Tickets, Analytique
- **Divergence notée** : `src/hooks/useAnalyticsEvents.ts` utilise `GET /api/v1/events?access_token=...` ≠ `GET /api/v1/app/events`

## Signaux migration

| Domaine | État | Prochaine étape |
|---------|------|----------------|
| Auth | ⚠️ Non migré | Remplacer par auth Node avec JWKS |
| RBAC | 🟡 Partiel | Étendre guard à toutes routes |
| Caisse/Ledger | 🔄 En cours | Terminer idempotence PG |
| Autres domaines | 🟡 Partiels | Portage Node domaine par domaine |

*Document à jour au 18 décembre 2026 — fin de l'étape 0 « Audit / préparation ».*