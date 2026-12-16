# Phase 0 — Audit Rôles & Permissions

## 1. Rôles actuels

Dans `src/types/erp.ts` :
```ts
export type UserRole =
  | 'SUPERADMIN'
  | 'TENANT_ADMIN'
  | 'STATION_MANAGER'
  | 'CASHIER';
```

Dans le backend Go (`internal/auth/jwt.go`) :
```go
role := value(c.Metadata, "erp_role")
// rôles acceptés : SUPERADMIN, TENANT_ADMIN, STATION_MANAGER, CASHIER
```

Dans `server.ts` (Express) :
- `x-actor-role` header en mode demo (défaut `TENANT_ADMIN`)
- `TENANT_ADMIN` / `SUPERADMIN` peuvent créer des stations, modifier tarifs
- `CASHIER` ne peut pas configurer SMS, baies, tarifs, clôturer caisse
- `SUPERADMIN` requis pour `/api/v1/superadmin/*`

## 2. Modèle cible (INSTRUCTIONS.md)

### Espace A — Application cliente (/app)

| Rôle | Définition | Pouvoirs |
|------|-----------|----------|
| **OWNER** | Propriétaire de l'entreprise cliente | Pleins pouvoirs sur son entreprise (sous limites du abonnement) : clients, véhicules, commandes, prestations, prix, équipes, planning, caisse, stocks, commissions, rapports, paramètres, création MANAGER, définition permissions MANAGER, consultation abonnement, demande renouvellement/changement de plan, gestion stations dans limites du plan, support |
| **MANAGER** | Collaborateur désigné par OWNER | Permissions configurables par OWNER : création/modification clients, véhicules, commandes, affectation laveurs, planning, encaissement, ouverture/clôture caisse, dépenses, stocks, rapports, impression reçus, prestations/tarifs si autorisé |

**Interdictions absolues pour MANAGER** (non configurables) : changer plan, modifier tarifs abonnement, renouveler/annuler abonnement, créer/supprimer station, modifier limites plan, modifier permissions OWNER, créer un autre OWNER, se promouvoir OWNER, supprimer historique caisse/grand livre/lavages, modifier commandes clôturées, supprimer historiques d'audit, supprimer comptes clients, accéder SuperAdmin.

### Espace B — SuperAdmin (/admin)

Un seul rôle : **SUPERADMIN** (propriétaire de la plateforme SaaS).
- Administrer entreprises clientes, examiner/valider/refuser souscriptions, activer/renouveler/suspendre/réactiver/archiver des abonnements, changer plans, gérer tarifs offres, gérer privilèges, stats globales, tickets dépannage, intervention à distance auditée, journaux de sécurité.
- Aucun OWNER/MANAGER ne peut accéder /admin.

## 3. Matrice des permissions (cible)

| Permission | OWNER | MANAGER |
|------------|-------|---------|
| Consulter dashboard | Oui | Configurable |
| Créer clients | Oui | Configurable |
| Modifier clients | Oui | Configurable |
| Créer véhicules | Oui | Configurable |
| Créer commandes | Oui | Configurable |
| Modifier commandes en cours | Oui | Configurable |
| Affecter laveurs | Oui | Configurable |
| Gérer planning | Oui | Configurable |
| Ouvrir caisse | Oui | Configurable |
| Encaisser espèces | Oui | Configurable |
| Clôturer caisse | Oui | Configurable |
| Consulter historique caisse | Oui | Configurable |
| Consulter historique lavages | Oui | Configurable |
| Enregistrer dépenses | Oui | Configurable |
| Gérer stocks | Oui | Configurable |
| Configurer prestations | Oui | Configurable |
| Modifier tarifs | Oui | Configurable |
| Consulter rapports | Oui | Configurable |
| Exporter rapports | Oui | Configurable |
| Gérer employés | Oui | Configurable |
| Gérer abonnements | Oui | Non |
| Modifier le plan | Oui (demande seulement) | Non |
| Créer une station | Oui (sous limites) | Non |
| Supprimer historique | Non | Non |
| Accéder SuperAdmin | Non | Non |

## 4. Modèle de données RBAC cible

Tables à créer (migration à venir) :

| Table | Objet |
|-------|-------|
| `roles` | OWNER, MANAGER (définis par tenant) |
| `permissions` | Référentiel des permissions métiers |
| `role_permissions` | Lien rôle → permissions (par défaut) |
| `user_roles` | Lien utilisateur → rôle (dans un tenant) |
| `user_permission_overrides` | Surcharges permissions par utilisateur (ajout/retrait) |
| `permission_audit_logs` | Historique des changements de permissions |

Règles :
- Permissions stockées en PostgreSQL, recalculées côté serveur à chaque requête.
- Frontend reflète uniquement les droits renvoyés par le backend.
- Invalidation rapide des permissions après changement par OWNER.
- Un utilisateur ne peut jamais s'accorder une permission à lui-même.
- Rôles et permissions vérifiés côté serveur, jamais depuis des headers non vérifiés.

## 5. Écart actuel vs cible

| Élément | Actuel | Cible |
|---------|--------|-------|
| Rôles | SUPERADMIN/TENANT_ADMIN/STATION_MANAGER/CASHIER | OWNER/MANAGER (client) + SUPERADMIN (plateforme) |
| Stockage des rôles | JWT `app_metadata` + en-têtes HTTP | Tables `roles`/`user_roles` en base + JWT |
| Permissions | Vérifications ad-hoc dans handlers Express | Moteur RBAC dynamique en base |
| Personnalisation MANAGER | Non existante | Écran Paramètres > Utilisateurs > Gérant > Permissions |
| Interdictions MANAGER | Partielles | Règles de sécurité non configurables appliquées côté serveur |
| Invalidation permissions | Non gérée | Invalidation immédiate côté serveur |

## 6. Plan d'implémentation (Phase 4)

1. Créer tables `roles`, `permissions`, `role_permissions`, `user_roles`, `user_permission_overrides`, `permission_audit_logs`.
2. Migrer les rôles existants (TENANT_ADMIN → OWNER, STATION_MANAGER/CASHIER → MANAGER avec permissions par défaut).
3. Implémenter le moteur RBAC côté Go (chargement des permissions effectives par utilisateur+tenant).
4. Vérifier les permissions sur chaque route Go avant exécution.
5. Construire l'écran de configuration des permissions MANAGER côté frontend.
6. Appliquer les interdictions absolues MANAGER comme règles non configurables.