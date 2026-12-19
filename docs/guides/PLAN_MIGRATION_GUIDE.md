# Guide de migration des plans d'abonnement

Ce guide décrit la procédure pour migrer un tenant d'un plan vers un autre (montée ou descente de gamme).

---

## Plans disponibles

| Code | Prix FCFA | maxStations | maxWashers | maxManagers | Caractéristiques clés |
|------|-----------|-------------|------------|-------------|----------------------|
| `STARTER` | 8 000 | 1 | 5 | 1 | 1 station, inventaire, reçus PDF |
| `PRO` | 18 000 | 3 | 15 | 5 | Multi-station, analytics, rapports avancés, export CSV |
| `ENTERPRISE` | 35 000 | 10 | 50 | 20 | Multi-site, CRM fidélité, planning avancé, support prioritaire |

---

## Étape 1 — Vérifier la compatibilité

Avant toute migration, vérifier que le tenant peut passer au plan cible :

```http
POST /api/v1/subscriptions/validate-compatibility
```

Corps :

```json
{
  "tenantId": "<uuid-du-tenant>",
  "targetPlanCode": "PRO"
}
```

Réponses possibles :
- `{ "compatible": true, "message": "Plan compatible" }` — Migration possible
- `{ "compatible": false, "message": "Déjà sur ce plan" }` — Le tenant est déjà sur ce plan
- `{ "compatible": false, "message": "Plan cible introuvable" }` — Plan inconnu

---

## Étape 2 — Calculer les économies (optionnel)

Pour une montée de gamme, calculer la différence de prix :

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

Réponse :

```json
{ "monthly": 10000, "annual": 120000 }
```

---

## Étape 3 — Créer une demande de migration

Créer une demande de type `UPGRADE` ou `DOWNGRADE` :

```http
POST /api/v1/subscriptions/request
```

Corps (exemple montée STARTER → PRO) :

```json
{
  "tenantId": "<uuid-du-tenant>",
  "requestedPlanCode": "PRO",
  "requestType": "UPGRADE",
  "amountFCFA": 18000,
  "paymentMethod": "MOBILE_MONEY",
  "paymentReference": "OM123456789"
}
```

---

## Étape 4 — Révision et approbation

Un SuperAdmin révise la demande :

```http
POST /api/v1/subscriptions/requests/<id>/review
```

Corps (approbation) :

```json
{
  "action": "APPROVE",
  "reviewedBy": "<uuid-du-superadmin>"
}
```

Une fois approuvée, l'abonnement est activé automatiquement avec le nouveau plan.

---

## Étape 5 — Vérifier les nouvelles entitements

Après migration, confirmer que le tenant bénéficie des nouvelles limites :

```http
GET /api/v1/superadmin/tenants/<tenant-id>/entitlements
```

---

## Cas particuliers

### Descente de gamme (DOWNGRADE)

Une descente de gamme peut réduire les limites disponibles. Vérifier avant migration que l'usage actuel du tenant ne dépasse pas les limites du plan cible (stations, laveurs, managers). Sinon, la migration peut être bloquée ou nécessiter une réduction d'usage préalable.

### Tenant sans abonnement actif

Si le tenant n'a pas d'abonnement actif, une demande de type `NEW` doit être créée plutôt qu'une `UPGRADE`/`DOWNGRADE`.

### Paiement manuel

Si le paiement est effectué hors ligne (espèces, chèque), l'enregistrer après approbation :

```http
POST /api/v1/subscriptions/tenants/<tenant-id>/payment
```

---

## Annulation d'une migration en cours

Si une demande est encore en `PENDING_REVIEW`, elle ne peut pas être annulée directement via l'API. Elle doit être rejetée par un SuperAdmin.
