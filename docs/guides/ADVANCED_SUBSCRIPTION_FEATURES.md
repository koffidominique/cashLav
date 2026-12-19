# Fonctionnalités Avancées d'Abonnement

Ce document détaille les fonctionnalités avancées de gestion d'abonnement implémentées dans la Phase 5 (Sprint 5-6).

---

## 1. Gestion des versions de plan (Plan Versioning)

Le système de versioning conserve un historique complet des changements de plan par tenant, permettant le rollback et la comparaison entre versions.

### Table `plan_versions`

| Colonne | Type | Description |
|---------|------|-------------|
| `id` | UUID | Clé primaire |
| `tenant_id` | UUID | Référence vers le tenant |
| `plan_code` | TEXT | Code du plan (STARTER, PRO, ENTERPRISE) |
| `entitlements` | JSONB | Entitlements capturés à ce moment |
| `changed_at` | TIMESTAMP | Date du changement |
| `changed_by` | TEXT | Utilisateur ayant initié le changement |
| `reason` | TEXT | Motif du changement |

Index : `plan_versions_tenant_idx` sur `tenant_id`.

### Endpoints

#### Lister l'historique des versions d'un tenant

```http
GET /api/v1/superadmin/tenants/:id/plan-versions
```

**Réponse (200)** :

```json
{
  "versions": [
    {
      "id": "uuid",
      "tenantId": "uuid",
      "planCode": "PRO",
      "entitlements": { "maxStations": 3, "maxWashers": 20, ... },
      "changedAt": "2026-12-19T05:00:00Z",
      "changedBy": "admin-uuid",
      "reason": "Migration vers PRO"
    }
  ]
}
```

#### Récupérer une version spécifique

```http
GET /api/v1/superadmin/plan-versions/:versionId
```

#### Enregistrer une nouvelle version

```http
POST /api/v1/superadmin/tenants/:id/plan-versions
```

Corps :

```json
{
  "planCode": "ENTERPRISE",
  "changedBy": "admin-uuid",
  "reason": "Croissance d'activité"
}
```

#### Rollback vers une version précédente

```http
POST /api/v1/superadmin/tenants/:id/plan-versions/rollback
```

Corps :

```json
{
  "versionId": "uuid-de-la-version-cible",
  "changedBy": "admin-uuid"
}
```

Cela crée une nouvelle version avec les entitlements de la version cible.

#### Comparer deux versions

```http
GET /api/v1/superadmin/plan-versions/compare?from=<id1>&to=<id2>
```

**Réponse (200)** :

```json
{
  "fromVersion": { ... },
  "toVersion": { ... },
  "added": { "allowLoyaltyCRM": true },
  "removed": {},
  "changed": { "maxStations": { "from": 3, "to": 10 } },
  "unchanged": { "allowInventoryModule": true, ... }
}
```

---

## 2. Règles d'upgrade conditionnelles

Les règles d'upgrade permettent de définir des conditions métier qu'un tenant doit remplir avant de pouvoir monter en gamme.

### Table `upgrade_rules`

| Colonne | Type | Défaut | Description |
|---------|------|--------|-------------|
| `id` | UUID | - | Clé primaire |
| `tenant_id` | UUID | - | Référence vers le tenant |
| `min_months_active` | INTEGER | 0 | Ancienneté minimale en mois |
| `min_cash_sessions` | INTEGER | 0 | Nombre minimal de sessions de caisse |
| `no_unpaid_expenses` | BOOLEAN | false | Pas de dépenses impayées requises |
| `allowed_target_plans` | JSONB | `[]` | Plans cibles autorisés (vide = tous) |
| `active` | BOOLEAN | true | Règle active ou non |
| `created_at` | TIMESTAMP | - | Date de création |
| `updated_at` | TIMESTAMP | - | Date de modification |

Index : `upgrade_rules_tenant_idx` sur `tenant_id`.

### Endpoints

#### Récupérer ou créer les règles d'un tenant

```http
GET /api/v1/superadmin/tenants/:id/upgrade-rules
```

Si aucune règle n'existe, une règle par défaut (toutes les conditions désactivées) est créée.

#### Mettre à jour les règles

```http
PUT /api/v1/superadmin/tenants/:id/upgrade-rules
```

Corps :

```json
{
  "minMonthsActive": 3,
  "minCashSessions": 10,
  "noUnpaidExpenses": true,
  "allowedTargetPlans": ["PRO", "ENTERPRISE"],
  "active": true
}
```

#### Valider une upgrade

```http
POST /api/v1/superadmin/tenants/:id/upgrade-rules/validate
```

Corps :

```json
{
  "targetPlanCode": "ENTERPRISE"
}
```

**Réponse (200)** :

```json
{
  "allowed": true,
  "failedConditions": [],
  "targetPlan": "ENTERPRISE"
}
```

Ou en cas de blocage :

```json
{
  "allowed": false,
  "reason": "Upgrade bloqué: Ancienneté insuffisante: 1 mois actif(s), 3 requis",
  "failedConditions": ["Ancienneté insuffisante: 1 mois actif(s), 3 requis"],
  "targetPlan": "ENTERPRISE"
}
```

---

## 3. Rapports et Analytics d'entitlements

### Endpoints

#### Rapport d'utilisation par plan

```http
GET /api/v1/superadmin/analytics/plan-usage
```

**Réponse (200)** :

```json
[
  {
    "planCode": "STARTER",
    "planName": "STARTER",
    "tenantCount": 15,
    "activeTenantCount": 12,
    "avgStations": 1.0,
    "avgWashers": 3.5,
    "avgManagers": 0.8,
    "featureAdoption": {
      "allowInventoryModule": { "adopted": 15, "percentage": 100 },
      "allowExportPDF": { "adopted": 15, "percentage": 100 }
    }
  }
]
```

#### Taux d'adoption des features par plan

```http
GET /api/v1/superadmin/analytics/feature-adoption
```

**Réponse (200)** :

```json
{
  "STARTER": [
    { "feature": "allowInventoryModule", "adoptedBy": 15, "totalTenants": 15, "percentage": 100 },
    { "feature": "allowExportPDF", "adoptedBy": 15, "totalTenants": 15, "percentage": 100 }
  ],
  "PRO": [
    { "feature": "allowCrossStationAnalytics", "adoptedBy": 8, "totalTenants": 8, "percentage": 100 }
  ]
}
```

#### Prédictions d'upgrade

```http
GET /api/v1/superadmin/analytics/upgrade-predictions
```

Identifie les tenants qui ont atteint les limites de leur plan actuel et recommandent un upgrade.

**Réponse (200)** :

```json
[
  {
    "tenantId": "uuid",
    "tenantName": "Lagunes Auto Clean CI",
    "currentPlan": "STARTER",
    "recommendedPlan": "PRO",
    "confidence": 0.8,
    "reasons": [
      "Limite atteinte sur le plan STARTER",
      "Stations: 1/1",
      "Laveurs: 5/5",
      "Managers: 1/1"
    ],
    "potentialMonthlyIncreaseFCFA": 10000
  }
]
```

---

## Requêtes SQL d'analytics utiles

### Tenants proches de leurs limites

```sql
SELECT
  t.id,
  t.plan_code,
  COUNT(s.id) as station_count,
  COUNT(w.id) as washer_count,
  COUNT(m.id) FILTER (WHERE m.role = 'MANAGER') as manager_count
FROM tenants t
LEFT JOIN stations s ON s.tenant_id = t.id
LEFT JOIN washers w ON w.tenant_id = t.id
LEFT JOIN members m ON m.tenant_id = t.id AND m.role = 'MANAGER'
GROUP BY t.id, t.plan_code
HAVING COUNT(s.id) >= (
  SELECT max_stations FROM subscription_plans sp WHERE sp.code = t.plan_code
)
OR COUNT(w.id) >= (
  SELECT max_washers FROM subscription_plans sp WHERE sp.code = t.plan_code
);
```

### Historique des changements de plan sur 30 jours

```sql
SELECT
  pv.tenant_id,
  pv.plan_code,
  pv.changed_at,
  pv.reason
FROM plan_versions pv
WHERE pv.changed_at >= NOW() - INTERVAL '30 days'
ORDER BY pv.changed_at DESC;
```

### Répartition des tenants par plan

```sql
SELECT
  plan_code,
  COUNT(*) as tenant_count
FROM tenants
GROUP BY plan_code
ORDER BY tenant_count DESC;
```

---

## Workflow recommandé

1. Un tenant demande une upgrade via `POST /api/v1/subscriptions/request`
2. Le SuperAdmin valide les règles d'upgrade via `POST /api/v1/superadmin/tenants/:id/upgrade-rules/validate`
3. Si approuvé, l'abonnement est activé et une version de plan est enregistrée via `POST /api/v1/superadmin/tenants/:id/plan-versions`
4. En cas de problème, rollback via `POST /api/v1/superadmin/tenants/:id/plan-versions/rollback`
5. Suivi de l'adoption via les endpoints analytics
