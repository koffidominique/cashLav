# Inventaire API initial

Sources vérifiées : `src/lib/api.ts`, `src/lib/auth.ts`, `backend-go/cmd/server/main.go`, enregistrements `RegisterRoutes` des handlers. L'extraction statique dénombre 91 enregistrements Go : 9 auth, 66 app et 16 admin. Les URLs ci-dessous sont les routes enregistrées; payloads/réponses détaillés doivent être extraits et testés avant migration. Les routes auth ne sont pas sûres à utiliser avant remplacement.

## Santé et nouvelles routes backend Node

- `GET /health` — liveness Node.
- `GET /ready` — readiness PostgreSQL.
- `GET /api/v1/auth/identity` — **nouveau, Node uniquement**; bearer JWT Neon vérifié; renvoie l'identité cryptographique minimale.
- `GET /api/v1/auth/session` — **nouveau, Node uniquement**; retourne les memberships/stations/permissions actives issues du PostgreSQL local; 403 sans membership et 503 si le repository/DDL n'est pas disponible.
- `/documentation` — Swagger UI générée par Fastify.

Ces routes Node sont une fondation de migration et ne remplacent pas encore les routes Go existantes. Aucun endpoint métier Node n'est encore basculé.

## Auth (`/api/v1/auth`)

- `GET /config`
- `POST /login`, `/signup`, `/refresh`, `/onboarding`, `/logout`, `/recover`, `/password`
- `GET /session`

**Sécurité :** les implémentations actuelles incluent des réponses fictives et ne doivent pas être conservées comme authentification. Voir baseline.

## Application (`/api/v1/app`)

| Méthodes et chemins | Domaine |
|---|---|
| `GET /workspace`, `GET /analytics/overview`, `GET /events` | Workspace, analytique, SSE |
| `GET/PUT /sms/config`, `GET /sms/logs`, `POST /sms/send` | SMS |
| `GET/PUT /planning/shifts`, `POST /planning/rotate`, `POST /planning/leaves`, `GET /planning/leaves`, `PATCH /planning/leaves/{id}` | Planning/absences |
| `PATCH /washers/{id}/role`, `POST /washers`, `PATCH /washers/{id}/status` | Laveurs |
| `POST /orders`, `PATCH /orders/{id}/status` | Tickets opérationnels |
| `POST /cash/open`, `/cash/payments`, `/cash/refunds`, `/cash/expenses`, `/cash/washer-payouts`, `/cash/close`; `GET /cash/closures-history` | Caisse |
| `POST /stations`, `PATCH /bays/{id}` | Stations/baies |
| `POST /inventory`, `/inventory/{id}/restock`, `/inventory/{id}/consume`; `PATCH /inventory/{id}/threshold`; `DELETE /inventory/{id}` | Stocks |
| `PATCH /settings/company`, `POST /settings/bays`, `PATCH /settings/bays/{id}`, `PUT /settings/tariffs`, `POST /reset-demo` | Paramètres/démo |
| `GET/POST /members`, `PATCH /members/{id}`, `GET/PUT /members/{id}/permissions`, `GET /permissions`, `GET/POST /roles` | Membres et RBAC |
| `GET/POST /vehicle-categories`, `PATCH /vehicle-categories/{id}` | Catégories véhicules |
| `GET/POST /services`, `PATCH /services/{id}` | Services |
| `GET/POST /customers`, `PATCH /customers/{id}` | Clients |
| `GET/POST /vehicles`, `PATCH /vehicles/{id}` | Véhicules |
| `GET/POST /wash-orders`, `PATCH /wash-orders/{id}` | CRM/orders |
| `GET /subscription`, `POST /subscription/requests`, `/subscription/renewal-requests`, `/subscription/upgrade-requests` | Abonnements |
| `POST/GET /support/tickets` | Support tenant |

## Administration (`/api/v1/admin`)

Routes enregistrées derrière un middleware `SUPERADMIN` dans le routeur Go (mais identité JWT actuelle non fiable) :

- `GET /overview`, `/tenants`, `/plans`, `/subscription-requests`, `/support/tickets`
- `POST /tenants`, `/subscription-payments`, `/subscription-requests/{id}/approve`, `/subscription-requests/{id}/reject`, `/subscriptions/{id}/renew`, `/support/tickets/{id}/messages`
- `PATCH /tenants/{id}/status`, `/tenants/{id}/plan`, `/plans/{id}`, `/subscriptions/{id}/plan`
- `PUT /plans/{code}`

## Correspondance des consommateurs

Le client `src/lib/api.ts` utilise aussi les opérations de membres/permissions, services, clients, véhicules, wash-orders, support, abonnement et admin décrites ci-dessus. Il gère le bearer token et retry après refresh. Contrats des réponses de nombreuses opérations sont des enveloppes `workspace`; ne pas changer sans migration des consommateurs. `src/hooks/useAnalyticsEvents.ts` utilise `GET /api/v1/events?access_token=...`, qui ne correspond pas à l'enregistrement `GET /api/v1/app/events`; vérifier cette divergence, et supprimer les tokens de query string lors de la refonte.

**Non recensé comme route backend au moment de l'audit :** endpoint explicite de véhicules/tickets de lavage n'est pas équivalent à toutes les opérations de paiement; comparer l'intégralité du client et du handler lors de la parité. Aucun endpoint de synchronisation générique dédié n'est observé.

## Portage Node en cours (mise à jour)
- `POST /api/v1/tickets` (Node) : guard `app.authenticate` + `requirePermission('tickets.create')` + contrôle payload explicite — membership du tenant exigé, `STATION_MISMATCH` hors périmètre stations (OWNER/SUPERADMIN exemptés). Testé par `backend-node/tests/app.test.ts`.
- `GET /api/v1/app/analytics/overview` (Node) : scope tenant/station vérifié depuis memberships live, `TENANT_SCOPE_DENIED`/`CROSS_STATION_DENIED`/`STATION_MISMATCH` ; sérialisation Fastify corrigée (`additionalProperties: true`) pour préserver le corps des réponses.
- Limite : la route tickets Node n'applique pas encore l'idempotence PostgreSQL (`Idempotency-Key`) et le numbering de tickets reste naïf (COUNT) — à remplacer par une séquence tenant-scoped transactionnelle avant bascule du frontend.
- Mise à jour tickets : numérotation transactionnelle via compteur `tenant_ticket_counters` verrouillé par UPSERT dans la même transaction que l'insert (remplace le `COUNT(*)` naïf, sensible aux courses multi-appareils). Idempotence PostgreSQL durable via `idempotency_keys` (claim `ON CONFLICT DO NOTHING`, replay 24 h renvoie la réponse d'origine, sinon `409 IDEMPOTENCY_CONFLICT`); en-tête `Idempotency-Key` lu par la route. Migration additive : `migrations/002_node_tickets_numbering_idempotency.sql`. Tests : `backend-node/tests/tickets-service.test.ts` (4 tests). Reste à appliquer la migration sur l'instance cible avant bascule frontend ; index unique `(tenant_id, ticket_number)` proposé mais commenté jusqu'à audit des doublons historiques.
