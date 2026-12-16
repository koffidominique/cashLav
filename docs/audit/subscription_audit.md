# Phase 0 — Audit Abonnements & Offres

## 1. Plans actuels

Dans `src/types/erp.ts` et `src/server/store.ts` :
```ts
export type PlanCode = 'STARTER' | 'BUSINESS' | 'ENTERPRISE';
```

Plans configurés en dur dans l'état initial (démo) :
- STARTER, BUSINESS, ENTERPRISE avec `maxStations`, `maxUsers`, `allowCrossStationAnalytics`, `allowInventoryModule`, `allowLoyaltyCRM`, `allowCompensatingRefunds`.

Dans les migrations Go (`002_multi_tenant_and_ledger.sql`) :
```sql
CREATE TABLE subscription_plans (
  code TEXT PRIMARY KEY, -- STARTER, BUSINESS, ENTERPRISE
  name TEXT NOT NULL,
  monthly_price_fcfa BIGINT NOT NULL,
  entitlements JSONB NOT NULL,
  ...
);
```

Abonnements : table `subscriptions` avec statut `ACTIVE | EXPIRED | SUSPENDED`.

## 2. Modèle cible (INSTRUCTIONS.md)

### Deux offres commerciales

| Élément | STARTER | PRO |
|---------|---------|-----|
| Prix | 10 000 FCFA / mois | 20 000 FCFA / mois |
| Cible | Petites stations indépendantes, entrepreneurs débutants | Stations établies, forte fréquentation, expansion |
| Stations | 1 | Jusqu'à 3 |
| Comptes OWNER | 1 | 1 |
| Comptes MANAGER | 1 | Jusqu'à 5 |
| Clients | Illimités | Illimités |
| Véhicules | Illimités | Illimités |
| Commandes | Illimitées | Illimitées |
| Prestations | Configurables | Configurables |
| Catégories véhicules | Configurables | Configurables |
| Caisse espèces | Complète | Complète |
| Historique caisses | 90 jours (interface) | Illimité |
| Historique lavages | 12 mois (interface) | Illimité |
| Laveurs | Jusqu'à 5 | Jusqu'à 20 |
| Planning | Essentiel | Avancé |
| Stocks | Essentiel | Avancé |
| Dépenses | Oui | Avancées |
| Rapports | Essentiels | Avancés |
| Dashboard temps réel | Oui | Oui |
| Export PDF | Oui | Oui (PDF/CSV) |
| Comparatif multi-stations | Non | Oui |
| Analytics avancés | Non | Oui |
| Fidélisation clients | Non | Oui |
| Commissions avancées | Non | Oui |
| Support | Standard | Prioritaire |

### États d'abonnement cibles

DRAFT → PENDING_REVIEW → APPROVED → ACTIVE → EXPIRING_SOON → EXPIRED → SUSPENDED → REJECTED → CANCELLED

### Parcours de souscription

1. Entreprise demande un abonnement (STARTER ou PRO)
2. Soumission de la demande
3. Apparition dans la console SuperAdmin (`/admin/subscription-requests`)
4. SuperAdmin examine, valide ou refuse
5. SuperAdmin enregistre le règlement manuel (espèces uniquement, aucun paiement en ligne)
6. Activation de l'abonnement
7. Notification au propriétaire

**Règle d'or :** Aucun compte client ne peut activer son propre abonnement en modifiant une requête. Le SuperAdmin est l'unique autorité.

### Renouvellement

OWNER soumet une demande de renouvellement. SuperAdmin peut vérifier règlement, prolonger, changer plan, appliquer remise, refuser, suspendre. Historique complet conservé.

### Expiration

- Rappels J-7, J-3, J-0, puis notification après expiration
- À expiration : blocage opérations métier, consultation facturation et renouvellement autorisée, données conservées, jamais de suppression automatique des commandes/écritures financières
- Période de grâce configurable par SuperAdmin

### Upgrade / Downgrade

- STARTER → PRO : nouveaux entitlements après validation, stations supplémentaires autorisées, fonctionnalités avancées activées
- PRO → STARTER : ne jamais supprimer automatiquement stations excédentaires, bloquer créations au-delà des limites, résolution administrative des dépassements, accès lecture aux historiques préservé, données financières préservées

## 3. Écart actuel vs cible

| Élément | Actuel | Cible |
|---------|--------|-------|
| Plans | STARTER / BUSINESS / ENTERPRISE | STARTER / PRO |
| Prix | Non définis en dur (configurables) | 10 000 / 20 000 FCFA |
| États abonnement | ACTIVE / SUSPENDED / TRIAL | DRAFT, PENDING_REVIEW, APPROVED, ACTIVE, EXPIRING_SOON, EXPIRED, SUSPENDED, REJECTED, CANCELLED |
| Workflow souscription | Activation directe (superadmin/tenants) | Demande → révision SuperAdmin → validation/règlement manuel → activation |
| Paiement abonnement | Enregistrement direct | Validation manuelle par SuperAdmin (espèces) |
| Historique abonnements | Table `subscriptions` basique | `subscription_requests`, `subscription_payments`, `subscription_events`, `plan_versions` |
| Entitlements | Centralisés mais plans BUSINESS/ENTERPRISE | Moteur d'entitlements centralisé, STARTER/PRO uniquement |
| Limites applicables | Partielles | Appliquées côté serveur sur chaque création (stations, utilisateurs, laveurs) |

## 4. Tables de données cibles (abonnement)

| Table | Objet |
|-------|-------|
| `subscription_plans` | STARTER, PRO (existant, à adapter) |
| `plan_versions` | Historique des versions de tarifs/entitlements |
| `plan_entitlements` | Entitlements par plan et version |
| `subscriptions` | Abonnements actifs avec états étendus |
| `subscription_requests` | Demandes de souscription/renouvellement/upgrade |
| `subscription_payments` | Enregistrements de règlement manuel (SuperAdmin) |
| `subscription_events` | Journal des changements d'état |

## 5. Plan d'implémentation (Phase 5)

1. Remplacer `PlanCode` STARTER/BUSINESS/ENTERPRISE par STARTER/PRO dans les types et migrations.
2. Inscrire les deux plans avec prix 10 000 / 20 000 FCFA et entitlements selon la matrice cible.
3. Créer tables `plan_versions`, `plan_entitlements`, `subscription_requests`, `subscription_payments`, `subscription_events`.
4. Implémenter le moteur d'entitlements côté Go (vérification des limites avant chaque écriture : maxStations, maxManagers, maxWashers, fonctionnalités).
5. Construire le parcours de demande de souscription côté frontend (`/app/subscription`) et traitement SuperAdmin (`/admin/subscription-requests`).
6. Implémenter les rappels d'expiration (J-7, J-3, J-0, après expiration).
7. Gérer upgrade/downgrade avec préservation des données.