# API Entitlements — Droits et fonctionnalités par plan

Base URL : `http://<host>:<port>/api/v1`

Tous les endpoints nécessitent une authentification Bearer JWT (`Authorization: Bearer <token>`).

---

## Catalogue de plans

Trois plans sont disponibles dans le catalogue centralisé (`subscription_plans`) :

| Code | Nom | Prix FCFA | Période d'essai | Description |
|------|-----|-----------|-----------------|-------------|
| `STARTER` | STARTER | 8 000 | 14 jours | Pour les stations indépendantes débutantes |
| `PRO` | PRO | 18 000 | 14 jours | Pour les stations établies avec forte fréquentation |
| `ENTERPRISE` | ENTERPRISE | 35 000 | 30 jours | Pour les réseaux de stations multi-sites |

---

## Entitlements (droits) par plan

Chaque plan définit un ensemble d'entitlements :

| Entitlement | STARTER | PRO | ENTERPRISE |
|-------------|---------|-----|------------|
| `maxStations` | 1 | 3 | 10 |
| `maxWashers` | 5 | 15 | 50 |
| `maxManagers` | 1 | 5 | 20 |
| `allowCrossStationAnalytics` | false | true | true |
| `allowInventoryModule` | true | true | true |
| `allowLoyaltyCRM` | false | false | true |
| `allowCompensatingRefunds` | false | true | true |
| `allowAdvancedPlanning` | false | false | true |
| `allowAdvancedReports` | false | true | true |
| `allowExportCSV` | false | true | true |
| `allowExportPDF` | true | true | true |
| `allowPrioritySupport` | false | false | true |
| `allowAdvancedCash` | false | false | true |
| `allowMultiStationComparison` | false | true | true |
| `allowAdvancedAnalytics` | false | false | true |
| `maxHistoryDaysCash` | 90 | 90 | 365 |
| `maxHistoryDaysTickets` | 365 | 365 | 730 |

---

## 1. Récupérer les entitlements d'un tenant

```http
GET /api/v1/superadmin/tenants/:tenantId/entitlements
```

Nécessite le rôle **SUPERADMIN**.

Retourne les entitlements effectives du tenant (plan de base + override éventuel).

**Réponse (200)** :

```json
{
  "tenantId": "string (UUID)",
  "entitlements": {
    "maxStations": 3,
    "maxWashers": 15,
    "maxManagers": 5,
    "allowCrossStationAnalytics": true,
    "allowInventoryModule": true,
    "allowLoyaltyCRM": false,
    "allowCompensatingRefunds": true,
    "allowAdvancedPlanning": false,
    "allowAdvancedReports": true,
    "allowExportCSV": true,
    "allowExportPDF": true,
    "allowPrioritySupport": false,
    "allowAdvancedCash": false,
    "allowMultiStationComparison": true,
    "allowAdvancedAnalytics": false,
    "maxHistoryDaysCash": 90,
    "maxHistoryDaysTickets": 365
  }
}
```

**Erreurs** :
- `400 INVALID_TENANT_ID` — ID de tenant invalide
- `403 SUPERADMIN_REQUIRED` — Rôle SUPERADMIN requis
- `404 TENANT_NOT_FOUND` — Tenant introuvable
- `503 DATABASE_UNAVAILABLE`

---

## 2. Vérifier l'accès à une fonctionnalité (garde interne)

L'accès à une fonctionnalité est vérifié par le `FeatureAccessGuard` qui combine :
1. **RBAC** : l'acteur doit avoir la permission requise (ex: `subscriptions.view`) et être actif
2. **Entitlement** : le plan du tenant doit inclure la fonctionnalité demandée

Réponse de décision :

```json
{
  "allowed": true,
  "reason": "ALLOW",
  "planCode": "PRO"
}
```

Ou en cas de refus :

```json
{
  "allowed": false,
  "reason": "FEATURE_NOT_ENTITLED",
  "planCode": "STARTER"
}
```

Raisons de refus possibles :
- `INACTIVE` — L'acteur n'est pas actif
- `UNKNOWN_ROLE` — Rôle non reconnu
- `TENANT_MISMATCH` — Le tenant de l'acteur ne correspond pas au scope
- `STATION_MISMATCH` — La station n'est pas dans le périmètre de l'acteur
- `PERMISSION_DENIED` — L'acteur n'a pas la permission requise
- `FEATURE_NOT_ENTITLED` — La fonctionnalité n'est pas incluse dans le plan

---

## 3. Vérifier les limites de création (stations, laveurs, managers)

Les méthodes `canCreateStation`, `canCreateWasher`, `canCreateManager` retournent `true` si le tenant est sous sa limite, `false` sinon.

Les méthodes `requireStationLimit`, `requireWasherLimit`, `requireManagerLimit` lèvent une `EntitlementLimitError` si la limite est atteinte :

```json
{
  "code": "STATION_LIMIT_EXCEEDED",
  "message": "Limite de stations atteinte (3/3) pour le plan PRO",
  "current": 3,
  "limit": 3,
  "planCode": "PRO"
}
```

---

## 4. Compatibilité de plan

```http
POST /api/v1/subscriptions/validate-compatibility
```

Corps :

```json
{
  "tenantId": "string",
  "targetPlanCode": "ENTERPRISE"
}
```

**Réponse (200)** :

```json
{
  "compatible": true,
  "message": "Plan compatible"
}
```

Ou :

```json
{
  "compatible": false,
  "message": "Déjà sur ce plan"
}
```

Ou :

```json
{
  "compatible": false,
  "message": "Plan cible introuvable"
}
```

---

## 5. Calcul des économies de mise à niveau

```http
POST /api/v1/subscriptions/calculate-savings
```

Corps :

```json
{
  "fromPlanCode": "STARTER",
  "toPlanCode": "PRO"
}
```

**Réponse (200)** :

```json
{
  "monthly": 10000,
  "annual": 120000
}
```

Si le plan cible est moins cher ou égal, ou si un plan est inconnu :

```json
{ "monthly": 0, "annual": 0 }
```

---

## Codes d'erreur entitlements

| Code | HTTP | Signification |
|------|------|---------------|
| `SUPERADMIN_REQUIRED` | 403 | Rôle SUPERADMIN requis |
| `INVALID_TENANT_ID` | 400 | ID de tenant invalide |
| `TENANT_NOT_FOUND` | 404 | Tenant introuvable |
| `PLAN_NOT_FOUND` | 404 | Plan introuvable |
| `FEATURE_NOT_ENTITLED` | 403 | Fonctionnalité non incluse dans le plan |
| `STATION_LIMIT_EXCEEDED` | 403 | Limite de stations atteinte |
| `WASHER_LIMIT_EXCEEDED` | 403 | Limite de laveurs atteinte |
| `MANAGER_LIMIT_EXCEEDED` | 403 | Limite de managers atteinte |
| `DATABASE_UNAVAILABLE` | 503 | Base de données indisponible |

---

## Exemples curl

```bash
TOKEN="<jwt>"

# Voir les entitlements effectives d'un tenant
curl -s -H "Authorization: Bearer $TOKEN" \
  http://localhost:8080/api/v1/superadmin/tenants/<tenant-id>/entitlements | jq

# Valider la compatibilité d'un plan
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"tenantId":"<uuid>","targetPlanCode":"ENTERPRISE"}' \
  http://localhost:8080/api/v1/subscriptions/validate-compatibility | jq

# Calculer les économies d'une mise à niveau
curl -s -X POST -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"fromPlanCode":"STARTER","toPlanCode":"PRO"}' \
  http://localhost:8080/api/v1/subscriptions/calculate-savings | jq
```
