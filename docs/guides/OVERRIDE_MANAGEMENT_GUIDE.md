# Guide de gestion des overrides de plan

Les overrides permettent à un SuperAdmin d'appliquer des entitlements personnalisés à un tenant spécifique, au-delà ou en deçà de son plan de base. Un override peut être temporaire (avec date d'expiration) ou permanent.

---

## Qu'est-ce qu'un override ?

Un override fusionne des entitlements personnalisés par-dessus les entitlements du plan de base du tenant. Les champs fournis dans l'override remplacent ceux du plan ; les champs non fournis conservent la valeur du plan de base.

Exemple : un tenant sur le plan STARTER (maxStations: 1) reçoit un override avec `{ maxStations: 10, allowCrossStationAnalytics: true }`. Ses entitlements effectives deviennent maxStations: 10 et allowCrossStationAnalytics: true, tout en conservant les autres entitlements STARTER.

---

## 1. Appliquer un override à un tenant

```http
POST /api/v1/superadmin/tenants/:id/override
```

Nécessite le rôle **SUPERADMIN**.

Corps :

```json
{
  "override_data": {
    "allowCrossStationAnalytics": true,
    "maxStations": 10,
    "maxWashers": 20
  },
  "expires_at": "2027-01-01T00:00:00Z"
}
```

- `override_data` : entitlements à surcharger (partiel, seuls les champs fournis sont modifiés)
- `expires_at` : optionnel. Si absent ou `null`, l'override est permanent. Sinon, l'override expire à cette date.

**Réponse (200)** :

```json
{ "ok": true, "tenantId": "<uuid>" }
```

**Erreurs** :
- `400 INVALID_TENANT_ID` — ID de tenant invalide
- `404 TENANT_NOT_FOUND` — Tenant introuvable
- `400 OVERRIDE_FAILED` — Échec de l'application

---

## 2. Voir les entitlements effectives d'un tenant

```http
GET /api/v1/superadmin/tenants/:id/entitlements
```

Retourne les entitlements fusionnées (plan de base + override, si présent et non expiré).

**Réponse (200)** :

```json
{
  "tenantId": "<uuid>",
  "entitlements": {
    "maxStations": 10,
    "maxWashers": 20,
    "maxManagers": 1,
    "allowCrossStationAnalytics": true,
    "allowInventoryModule": true,
    ...
  }
}
```

---

## 3. Supprimer un override

```http
DELETE /api/v1/superadmin/tenants/:id/override
```

Supprime l'override du tenant. Le tenant revient alors aux entitlements de son plan de base.

**Réponse (200)** :

```json
{ "ok": true, "tenantId": "<uuid>" }
```

---

## 4. Comportement avec expiration

Lorsqu'un override a une `expires_at` passée :
- Les entitlements effectives reviennent au plan de base
- L'override n'est plus appliqué
- Le tenant peut recevoir un nouvel override à tout moment

---

## 5. Cas d'usage typiques

| Scénario | Override appliqué |
|----------|-------------------|
| Tenant STARTER a besoin temporairement de plus de stations | `{ "maxStations": 5 }` avec `expires_at` |
| Tenant PRO bénéficie d'une fonctionnalité ENTERPRISE en test | `{ "allowAdvancedAnalytics": true }` permanent |
| Tenant ENTERPRISE en réduction temporaire | `{ "maxWashers": 10, "allowLoyaltyCRM": false }` avec `expires_at` |

---

## 6. Bonnes pratiques

- Toujours vérifier les entitlements effectives après application d'un override (`GET /tenants/:id/entitlements`)
- Utiliser `expires_at` pour les overrides temporaires afin de éviter des droits persistants oubliés
- Documenter la raison de chaque override dans le journal d'audit (opérations sensibles loggées)
- Ne pas utiliser d'override pour contourner définitivement un plan : préférer une migration de plan (voir `PLAN_MIGRATION_GUIDE.md`)

---

## Exemples curl

```bash
TOKEN="<jwt>"

# Appliquer un override temporaire
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"override_data":{"maxStations":5,"allowCrossStationAnalytics":true},"expires_at":"2027-06-30T00:00:00Z"}' \
  http://localhost:8080/api/v1/superadmin/tenants/<tenant-id>/override | jq

# Voir les entitlements effectives
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/superadmin/tenants/<tenant-id>/entitlements | jq

# Supprimer l'override
curl -s -X DELETE -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/superadmin/tenants/<tenant-id>/override | jq
```
