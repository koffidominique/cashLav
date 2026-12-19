# API Subscription — Gestion des abonnements

Base URL : `http://<host>:<port>/api/v1`

Tous les endpoints nécessitent une authentification Bearer JWT (`Authorization: Bearer <token>`).

---

## 1. Créer une demande d'abonnement

```http
POST /api/v1/subscriptions/request
```

Corps :

```json
{
  "tenantId": "string (UUID)",
  "requestedPlanCode": "STARTER | PRO | ENTERPRISE",
  "requestType": "NEW | RENEWAL | UPGRADE | DOWNGRADE",
  "amountFCFA": 18000,
  "paymentMethod": "CASH | MOBILE_MONEY | BANK_TRANSFER",
  "paymentReference": "string optionnel"
}
```

**Réponse (201)** :

```json
{
  "id": "string (UUID)",
  "tenantId": "string",
  "requestedPlanCode": "PRO",
  "requestType": "UPGRADE",
  "status": "PENDING_REVIEW",
  "requestedAt": "2026-12-19T04:00:00Z"
}
```

**Erreurs** :
- `400 INVALID_PLAN` — Plan cible inconnu
- `409 EXISTING_SUBSCRIPTION` — Un abonnement actif existe déjà pour ce tenant (type NEW)
- `403 SUPERADMIN_REQUIRED` — Rôle SUPERADMIN requis
- `503 DATABASE_UNAVAILABLE`

---

## 2. Lister les demandes en attente

```http
GET /api/v1/subscriptions/requests/pending
```

**Réponse (200)** :

```json
{
  "requests": [
    {
      "id": "string",
      "tenantId": "string",
      "requestedPlanCode": "PRO",
      "requestType": "UPGRADE",
      "status": "PENDING_REVIEW",
      "requestedAt": "2026-12-19T04:00:00Z",
      "amountFCFA": 18000
    }
  ]
}
```

---

## 3. Réviser une demande (approuver / rejeter)

```http
POST /api/v1/subscriptions/requests/:id/review
```

Corps :

```json
{
  "action": "APPROVE | REJECT",
  "reviewedBy": "string (UUID)",
  "rejectionReason": "string (requis si action=REJECT)"
}
```

**Réponse (200)** — Approuvé :

```json
{
  "id": "string",
  "status": "APPROVED",
  "subscription": {
    "id": "string",
    "tenantId": "string",
    "planCode": "PRO",
    "status": "ACTIVE",
    "currentPeriodStart": "2026-12-19T04:00:00Z",
    "currentPeriodEnd": "2027-12-19T04:00:00Z"
  }
}
```

**Réponse (200)** — Rejeté :

```json
{
  "id": "string",
  "status": "REJECTED",
  "rejectionReason": "Motif du rejet"
}
```

**Erreurs** :
- `404 REQUEST_NOT_FOUND` — Demande introuvable
- `400 INVALID_ACTION` — Action invalide

---

## 4. Récupérer l'abonnement actif d'un tenant

```http
GET /api/v1/subscriptions/tenants/:tenantId/active
```

**Réponse (200)** :

```json
{
  "subscription": {
    "id": "string",
    "tenantId": "string",
    "planCode": "PRO",
    "status": "ACTIVE",
    "currentPeriodStart": "2026-12-19T04:00:00Z",
    "currentPeriodEnd": "2027-12-19T04:00:00Z",
    "trialStart": "2026-12-19T04:00:00Z",
    "trialEnd": "2027-01-02T04:00:00Z"
  }
}
```

**Réponse (200)** — Aucun abonnement actif :

```json
{ "subscription": null }
```

---

## 5. Annuler un abonnement

```http
DELETE /api/v1/subscriptions/tenants/:tenantId
```

Corps :

```json
{
  "reason": "string"
}
```

**Réponse (200)** :

```json
{ "ok": true, "tenantId": "string" }
```

**Erreurs** :
- `404 NO_ACTIVE_SUBSCRIPTION` — Aucun abonnement actif à annuler

---

## 6. Enregistrer un paiement manuel

```http
POST /api/v1/subscriptions/tenants/:tenantId/payment
```

Corps :

```json
{
  "amountFCFA": 18000,
  "paymentMethod": "CASH | MOBILE_MONEY | BANK_TRANSFER",
  "paymentReference": "string",
  "recordedBy": "string (UUID)"
}
```

**Réponse (200)** :

```json
{
  "ok": true,
  "tenantId": "string",
  "amountFCFA": 18000,
  "paymentRecordedAt": "2026-12-19T04:00:00Z"
}
```

---

## 7. Historique des demandes et abonnements

```http
GET /api/v1/subscriptions/tenants/:tenantId/history
```

**Réponse (200)** :

```json
{
  "requests": [ ... ],
  "subscriptions": [ ... ]
}
```

---

## Statuts d'abonnement

| Statut | Signification |
|--------|---------------|
| `DRAFT` | Brouillon, pas encore soumis |
| `PENDING_REVIEW` | En attente de révision par un administrateur |
| `APPROVÉ` | Approuvé, en attente d'activation |
| `ACTIVE` | Abonnement actif et valide |
| `EXPIRING_SOON` | Expire bientôt (période de grâce) |
| `EXPIRED` | Abonnement expiré |
| `SUSPENDED` | Abonnement suspendu |
| `REJECTED` | Demande rejetée |
| `CANCELLED` | Abonnement annulé |

---

## Types de demande

| Type | Signification |
|------|---------------|
| `NEW` | Nouvel abonnement |
| `RENEWAL` | Renouvellement |
| `UPGRADE` | Montée de gamme |
| `DOWNGRADE` | Descente de gamme |

---

## Méthodes de paiement

| Méthode | Signification |
|---------|---------------|
| `CASH` | Espèces (FCFA) |
| `MOBILE_MONEY` | Mobile Money (Orange Money, MTN MoMo, etc.) |
| `BANK_TRANSFER` | Virement bancaire |

---

## Exemples curl

```bash
TOKEN="<jwt>"

# Créer une demande d'abonnement
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"tenantId":"<uuid>","requestedPlanCode":"PRO","requestType":"UPGRADE","amountFCFA":18000,"paymentMethod":"MOBILE_MONEY","paymentReference":"OM123456"}' \
  http://localhost:8080/api/v1/subscriptions/request | jq

# Lister les demandes en attente
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/subscriptions/requests/pending | jq

# Approuver une demande
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"action":"APPROVE","reviewedBy":"<uuid>"}' \
  http://localhost:8080/api/v1/subscriptions/requests/<request-id>/review | jq

# Abonnement actif d'un tenant
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/subscriptions/tenants/<tenant-id>/active | jq

# Enregistrer un paiement manuel
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"amountFCFA":18000,"paymentMethod":"MOBILE_MONEY","paymentReference":"OM123456","recordedBy":"<uuid>"}' \
  http://localhost:8080/api/v1/subscriptions/tenants/<tenant-id>/payment | jq
```
