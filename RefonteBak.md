# MASTER PROMPT D’EXÉCUTION — SERVLAVAUTO 2.0

> Copie de référence opérationnelle du cahier des charges transmis dans la conversation. Le texte original étant très volumineux et reproduit deux fois dans le message, ce fichier en conserve toutes les décisions et obligations sous forme structurée et dédupliquée; il ne prétend pas être une transcription verbatim. La spécification complète demeure le message utilisateur correspondant.

## Mission

Moderniser l’ERP existant sans reconstruction arbitraire ni régression. Préserver React/TypeScript et les domaines métier déjà développés. Migrer progressivement vers une architecture exclusivement Node.js/TypeScript, Fastify, Drizzle ORM, Neon PostgreSQL, Neon Auth, Zod, jose, Vitest et OpenAPI. Mettre en œuvre le multi-tenant, le RBAC vérifié côté serveur et une synchronisation Controlled Offline. Supprimer Go seulement après parité démontrée. Préserver les données historiques.

## Décisions non négociables

- Backend Node.js exclusivement, TypeScript strict.
- Neon PostgreSQL central; accès serveur via Drizzle ORM.
- Neon Auth comme fournisseur d’identité; autorisation métier locale côté Node/PostgreSQL.
- Fastify, Zod, jose, Pino, Vitest, OpenAPI.
- Frontend React/TypeScript existant conservé.
- Controlled Offline et IndexedDB préservés et fiabilisés.
- Migration de données « Preserve »; aucune réinitialisation ni suppression destructive.
- Pas de `DATABASE_URL` inventée. L’ID projet Neon `br-bold-darkness-bjj4rnip` n’est pas une chaîne de connexion.
- Ne jamais exposer ou committer de secret. Les secrets historiques signalés comme compromis doivent être traités par une procédure coordonnée; aucun nettoyage Git distant ou déploiement sans autorisation.
- Ne pas supprimer le backend Go avant une migration par domaine, des tests de parité et la bascule vérifiée de tous les consommateurs.

## Préservation de l’existant

Avant chaque migration, inventorier les routes, contrats React, règles métier, schéma SQL, scripts, tests et dépendances Go. Préserver notamment dashboard, tickets/commandes, stations, baies, laveurs, clients, véhicules, catalogue/forfaits, caisse, sessions, paiements, remboursements, dépenses, clôture/Z, grand livre, stock, membres/RBAC, abonnements, SuperAdmin, analytics, SMS/notifications, impression/PDF/thermique, PWA, Service Worker, offline queue et IndexedDB. Découvrir également les modules présents dans le dépôt.

Classer chaque domaine : fonctionnel à préserver; fonctionnel à améliorer; partiel à terminer; défectueux à corriger; obsolète supprimable uniquement avec justification. Maintenir une matrice de parité.

## Audit initial requis

Inspecter l’arborescence/configuration, dépendances, routes API, auth, persistance locale, IndexedDB, migrations et relations SQL, CI/déploiement, références Go et tests. Points de départ : `backend-go/internal/handlers/auth.go`, `backend-go/internal/auth/jwtmiddleware.go`, `backend-go/cmd/server/main.go`, `src/lib/auth.ts`, `src/lib/api.ts`, `src/lib/offlineCashQueue.ts`, `src/hooks/useOfflineCashQueue.ts`, `src/hooks/useOnlineStatus.ts`, `src/components/OfflineIndicator.tsx`, `migrate.go`, `migrations/001_init_schema.sql`, `package.json`.

Livrables de référence : `docs/modernization/BASELINE_AUDIT.md`, `MIGRATION_PLAN.md`, `API_INVENTORY.md`, `DATABASE_INVENTORY.md`, `FEATURE_PARITY_MATRIX.md`.

## Architecture et migration backend

Architecture modulaire par domaine avec routes, schémas, contrôleurs, services métier, repositories, types et tests distincts. Le frontend appelle uniquement l’API; aucune connexion privilégiée PostgreSQL dans le navigateur. API versionnée `/api/v1` couvrant auth, users, tenants, stations, membres, permissions, clients, véhicules, services, forfaits, tickets, caisse, dépenses, ledger, stock, laveurs, planning, analytics, abonnements, sync et superadmin, ajustée aux routes constatées.

Pour chaque route Go : identifier contrat, règles et effets; réimplémenter en Node; tester parité; basculer les appels frontend; vérifier transactions et sécurité. Retirer ensuite seulement Go, ses fichiers/outils/scripts/CI/références. La build et le déploiement finaux ne doivent pas exiger Go.

## Neon Auth, identité et sessions

Neon Auth gère identité, inscription autorisée, authentification, sessions, récupération et changement de mot de passe selon les capacités officiellement disponibles. Le backend vérifie cryptographiquement les JWT avec jose et la configuration réelle JWKS/issuer/audience; jamais de clé ou endpoint supposé. Rejeter token invalide/expiré, vérifier `sub`, issuer/audience quand applicables et autres claims contractuels.

Après vérification, charger depuis PostgreSQL l’utilisateur local, statut, appartenances, tenants, stations, rôles et permissions courants. Ne faire confiance ni aux rôles JWT ni aux champs React/IndexedDB/requête. Aucun rôle SUPERADMIN fictif, aucun compte ou privilège implicite. Une session métier doit avoir un contexte non ambigu. Harmoniser `role`, `actorRole`, `tenantId`, `stationId`, `userId`, `actorEmail`.

Ne pas inventer d’API Neon Auth ni fabriquer un refresh parallèle si le fournisseur gère le renouvellement. Documenter login, création de compte, restauration, logout, expiration, récupération/réinitialisation, changement de mot de passe, comptes suspendus, absence de tenant, memberships multiples et changement de contexte autorisé.

## RBAC et isolation tenant

Rôles canoniques : SUPERADMIN (plateforme), OWNER, MANAGER, CASHIER; conserver et mapper progressivement `TENANT_ADMIN` et `STATION_MANAGER`. Permissions explicites par opération. Chaque route sensible vérifie côté serveur permissions courantes, statut du compte, tenant, station, périmètre et statut d’abonnement. Masquer un bouton n’est pas une protection.

OWNER gère les autorisations des collaborateurs de son périmètre, sans droit global SUPERADMIN. MANAGER ne s’élève pas, ne modifie pas ses permissions, un OWNER/SUPERADMIN ni un utilisateur hors scope. Accès inter-tenant interdit même si un identifiant HTTP est remplacé.

## PostgreSQL, migrations et finances

Auditer toutes les tables/colonnes/types/nullabilité/PK/FK/index/contraintes/RLS/relations/données/historiques et consommateurs. Examiner notamment tenants, stations, wash_bays, washers, service_packages, services, wash_tickets, cash_sessions, cash_expenses, inventory_items et toutes les autres structures.

Migrations versionnées, idempotentes/protégées, testées sur copie/dev/préproduction, stratégie expand-and-contract : ajout, backfill vérifié, coexistence, bascule, suppression uniquement prouvée inutile et autorisée. Aucune opération destructive ou migration de production sans sauvegarde vérifiée et autorisation.

Transactions PostgreSQL atomiques pour encaissement, remboursement, caisse et ledger. Prévenir doubles paiements/tickets, écritures partielles, concurrence multi-appareil. Conserver historiques; toute correction est une écriture traçable, pas une modification silencieuse. Variables validées par Zod au démarrage; `DATABASE_URL`, Neon Auth et secrets uniquement via environnement sécurisé. Production refuse les configurations obligatoires manquantes.

## Synchronisation Controlled Offline

Préserver IndexedDB existant et ses données. Statuts compatibles : PENDING, SYNCING, SYNCED, RETRY, CONFLICT, REJECTED, REQUIRES_AUTH, QUARANTINED. Chaque opération stocke ID, idempotency key, type, userId, tenantId, stationId, date, payload validable par Zod, statut et historique utile.

Une opération offline ne devient définitive qu’après acceptation serveur. L’utilisateur A ne doit jamais voir ses opérations envoyées avec le token de B après changement de compte. Conserver en attente/quarantaine, sans effacement silencieux; synchronisation exige subject authentifié identique et même tenant/station autorisés. Les IDs locaux ne prouvent jamais l’identité.

Consultation cache autorisée avec fraîcheur signalée. Paiement offline seulement si permission, session de caisse locale, ticket déjà synchronisé/éligible, station/tenant corrects, politique de limites configurée et idempotency key. Sinon refus/en attente. Par défaut, comptes/permissions/abonnements/admin/clôture définitive/suppression/config sensible nécessitent le réseau.

Créer moteur Node `/modules/synchronization` : auth, identité, membership, permissions actuelles, tenant/station, payload, idempotence DB, état réel ticket/caisse, règles, transaction et résultat explicite. Distinguer session expirée, utilisateur suspendu, permission révoquée, changement de tenant, doublon, ticket payé/supprimé/clôturé, conflit financier, panne réseau. Conflits visibles, historiques traçables, aucune réécriture silencieuse.

Front : reprendre `offlineCashQueue.ts`, hook, `useOnlineStatus`, `api.ts`, indicateur offline. Reprise backoff, compte/conflits/historique, coordination multi-onglets avec verrou navigateur et garantie finale PostgreSQL; une promesse mémoire seule ne suffit pas.

## Sécurité, qualité et observabilité

Type strict, validation Zod à toutes les entrées, SQL paramétré, rate limiting, CORS, headers sécurité, erreurs centralisées non divulgatrices, logs Pino sans mots de passe/tokens complets/secrets, audit opérations sensibles, fermeture propre, liveness et readiness DB. OpenAPI pour méthodes, auth, permissions, paramètres, schémas de requête/réponse et erreurs. Pagination des listes volumineuses.

## Tests requis

Vitest unitaires/intégration et tests PostgreSQL sur environnement de test : auth valide/incorrecte/expirée/signature, session/logout/suspension, absence tenant/station, récupération; OWNER/MANAGER/CASHIER, permissions/révocation, cross-tenant/station; migration/contraintes/transactions/restauration/isolation/idempotence/concurrence; offline retour réseau, doublons, ticket déjà payé/invalide, session expirée, révocation, changement A→B→A, reprise navigateur, multi-onglets, conflit/rejet/historique; régression ERP tickets, baies, laveurs, caisse, clôture Z, ledger, stock, clients/services, analytics, abonnements, PDF/impression.

Un build réussi ne suffit pas. Distinguer défauts préexistants et régressions; publier les résultats réels.

## Phases d’exécution

1. Audit, inventaires et tests de référence.
2. Fondation Node/TS, Fastify, env Zod, Neon/Drizzle, erreurs/logs/OpenAPI/health.
3. Neon Auth, JWT, memberships, RBAC et frontend auth.
4. Migration progressive des domaines métier, domaine par domaine avec parité.
5. Controlled Offline, idempotence, transactions et conflits.
6. Retrait définitif Go uniquement après preuve de parité.
7. Stabilisation, accessibilité, performance, documentation et préparation déploiement.

À chaque phase : contrôle Git, protection des changements existants, exécution des tests, mise à jour docs, statut clair et prochaine étape. Ne pas forcer push, supprimer branche/ressource ou déployer production sans autorisation.

## Commandes attendues

Scripts pour `dev`, frontend/backend/ensemble, build séparé/global, typecheck, lint, test unit/intégration, génération/migration/statut/vérification DB. Aucun script final ne démarre Go.

## Documents finaux attendus

`BASELINE_AUDIT.md`, `MIGRATION_PLAN.md`, `API_INVENTORY.md`, `DATABASE_INVENTORY.md`, `FEATURE_PARITY_MATRIX.md`, `ARCHITECTURE_SERVLAVAUTO_2.md`, `AUTHENTICATION_SECURITY.md`, `RBAC_PERMISSIONS.md`, `OFFLINE_SYNC_ARCHITECTURE.md`, `DATABASE_MIGRATION_REPORT.md`, `GO_REMOVAL_REPORT.md`, `TEST_REPORT.md`, `DEPLOYMENT_GUIDE.md`, `FINAL_IMPLEMENTATION_REPORT.md`.

Le rapport final indique l’existant, corrections, migrations/suppressions, données préservées, migrations et endpoints, Neon Auth, rôles/droits, offline, résultats de tests, limites et étapes production restantes.

## État d’exécution courant

Le travail doit continuer depuis le dépôt existant et la branche Arena active. Des documents d’audit, fondation Fastify/Drizzle, vérification JWT et première résolution de memberships/RBAC ont déjà été commencés; leur statut doit être vérifié dans Git et leurs limitations/tests réels conservés. Les flows Neon Auth, guards sur routes métier, migrations vérifiées, synchronisation complète et retrait Go ne sont pas réputés terminés tant que les tests et parités exigés ne sont pas satisfaits.

### Phases 2 et 3 — Terminées

**Phase 2 (Backend subscription & entitlements) :**
- `EntitlementsEngine` : moteur de droits, plans STARTER/PRO/ENTERPRISE, gardes d'accès `FeatureAccessGuard`, limites de création, calcul d'économies de mise à niveau — 100% statements/fonctions/lignes (31 tests unitaires).
- `SubscriptionWorkflowService` : demandes d'abonnement (NEW/RENEWAL/UPGRADE/DOWNGRADE), révision/approbation, activation, annulation, paiements manuels, historique, détection des expirations — 98% couverture.
- Routes SuperAdmin : 6 endpoints (plans, détail, mise à jour entitlements, override appliquer/supprimer, entitlements effectives), garde SUPERADMIN, validation Zod manuelle — 100% couverture des services, 5/5 tests routes passés.
- Suite backend vitest : 140 tests passés, 21 ignorés, couverture globale 68.6% statements.
- Typecheck `tsc --noEmit` : propre.

**Phase 3 (Documentation) :**
- `docs/api/SUBSCRIPTION_API.md` — endpoints abonnement
- `docs/api/ENTITLEMENTS_API.md` — endpoints entitlements
- `docs/api/SUPERADMIN_API.md` — superadmin (pointe vers `docs/superadmin/API_SUPERADMIN.md`)
- `docs/guides/PLAN_MIGRATION_GUIDE.md` — migration des plans
- `docs/guides/OVERRIDE_MANAGEMENT_GUIDE.md` — gestion des overrides
- `docs/guides/IVOIRE_PURCHASING_POWER.md` — pouvoir d'achat Côte d'Ivoire (XOF/FCFA, Mobile Money)
- `Roadmap.md` — items Phase 2/3 ajoutés
