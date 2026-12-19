# API SuperAdmin — Gestion des plans et overrides

Base URL : `http://<host>:<port>/api/v1/superadmin`

Tous les endpoints nécessitent :
- une authentification Bearer JWT (`Authorization: Bearer <token>`)
- le rôle **SUPERADMIN** actif sur un tenant (`tenant_members.role = 'SUPERADMIN'` et `status = 'ACTIVE'`)

---

## 1. Lister tous les plans

```http
GET /api/v1/superadmin/plans
```

**Réponse (200)** :
```json
{
  "plans": [
    {
      "code": "STARTER",
      "name": "STARTER",
      "priceFCFA": 8000,
      "description": "Pour les stations indépendantes débutantes",
      "trialDays": 14,
      "entitlements": { ... }
    },
    {
      "code": "PRO",
      "name": "PRO",
      "priceFCFA": 18000,
      "description": "Pour les stations établies avec forte fréquentation",
      "trialDays": 14,
      "entitlements": { ... }
    },
    {
      "code": "ENTERPRISE",
      "name": "ENTERPRISE",
      "priceFCFA": 35000,
      "description": "Pour les réseaux de stations multi-sites",
      "trialDays": 30,
      "entitlements": { ... }
    }
  ]
}
```

---

## 2. Détail d'un plan

```http
GET /api/v1/superadmin/plans/:code
```

Paramètre de chemin : `code` ∈ `{ STARTER, PRO, ENTERPRISE }`

**Réponse (200)** :
```json
{
  "plan": {
    "code": "PRO",
    "name": "PRO",
    "priceFCFA": 18000,
    "description": "...",
    "trialDays": 14,
    "entitlements": { ... }
  }
}
```

**Erreur (404)** : `PLAN_NOT_FOUND`

---

## 3. Modifier les entitlements d'un plan

```http
PUT /api/v1/superadmin/plans/:code
```

Corps :
```json
{
  "maxStations": 5,
  "allowAdvancedReports": true,
  "allowExportCSV": false
}
```

Seuls les champs fournis sont mis à jour (fusion partielle sur l'entitlements existant).

**Réponse (200)** :
```json
{
  "ok": true,
  "code": "PRO",
  "entitlements": { ... }
}
```

**Erreurs** :
- `404 PLAN_NOT_FOUND`
- `400 UPDATE_FAILED`

---

## 4. Appliquer un override à un tenant

```http
POST /api/v1/superadmin/tenants/:id/override
```

Paramètre de chemin : `id` (UUID du tenant)

Corps :
```json
{
  "override_data": {
    "allowCrossStationAnalytics": true,
    "maxStations": 10
  },
  "expires_at": "2027-01-01T00:00:00Z"
}
```

`expires_at` est optionnel. S'il est `null` ou absent, l'override n'expire pas.

**Réponse (200)** :
```json
{
  "ok": true,
  "tenantId": "<uuid>"
}
```

**Erreurs** :
- `404 TENANT_NOT_FOUND`
- `400 OVERRIDE_FAILED`

---

## 5. Supprimer un override de tenant

```http
DELETE /api/v1/superadmin/tenants/:id/override
```

**Réponse (200)** :
```json
{
  "ok": true,
  "tenantId": "<uuid>"
}
```

---

## 6. Voir les entitlements effectives d'un tenant

```http
GET /api/v1/superadmin/tenants/:id/entitlements
```

Retourne les entitlements fusionnées (plan de base + override éventuel).

**Réponse (200)** :
```json
{
  "tenantId": "<uuid>",
  "entitlements": {
    "maxStations": 10,
    "maxWashers": 20,
    "maxManagers": 5,
    "allowCrossStationAnalytics": true,
    ...
  }
}
```

---

## Codes d'erreur communs

| Code | HTTP | Signification |
|------|------|---------------|
| `SUPERADMIN_REQUIRED` | 403 | L'utilisateur authentifié n'a pas le rôle SUPERADMIN actif |
| `PLAN_NOT_FOUND` | 404 | Le plan demandé n'existe pas |
| `TENANT_NOT_FOUND` | 404 | Le tenant demandé n'existe pas |
| `UPDATE_FAILED` | 400 | Échec de la mise à jour des entitlements |
| `OVERRIDE_FAILED` | 400 | Échec de l'application de l'override |

---

## Exemples curl

```bash
TOKEN="<jwt>"

# Lister les plans
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/superadmin/plans | jq

# Détail d'un plan
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/superadmin/plans/PRO | jq

# Modifier les entitlements
curl -s -X PUT -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"allowAdvancedReports": true, "maxStations": 5}' \
  http://localhost:8080/api/v1/superadmin/plans/PRO | jq

# Appliquer un override
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"override_data": {"allowCrossStationAnalytics": true}, "expires_at": null}' \
  http://localhost:8080/api/v1/superadmin/tenants/<tenant-id>/override | jq

# Voir les entitlements effectives
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/superadmin/tenants/<tenant-id>/entitlements | jq

# Supprimer un override
curl -s -X DELETE -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/superadmin/tenants/<tenant-id>/override | jq
```
