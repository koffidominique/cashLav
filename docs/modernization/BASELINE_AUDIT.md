# ServLavAuto 2.0 — audit de référence (Phase 0)

**État au 17 décembre 2026 — branche `arena/3ae13521-servlavauto`.** Audit statique du dépôt; aucune base distante n'a été interrogée et aucun fichier de production/donnée n'a été modifié.

## Architecture constatée

- Frontend React 19 + TypeScript, Vite, PWA/Workbox, stockage local et API HTTP sous `/api/v1`.
- Les écrans appellent un client centralisé `src/lib/api.ts`. Le proxy Vite cible par défaut `127.0.0.1:8080` (`API_PROXY_TARGET` surchargeable).
- Backend présent dans `backend-go/`, Go/chi/`database/sql`, dépendant de `DATABASE_URL`. Il expose `/health`, `/ready`, `/api/v1/auth`, `/api/v1/app`, `/api/v1/admin`.
- PostgreSQL : migration initiale SQL `migrations/001_init_schema.sql`; des scripts Go séparés (`migrate.go`, `run_migration.go`, `test_neon_conn.go`) sont également suivis. La base réelle, l'état d'application des migrations et les données ne sont pas vérifiables depuis le dépôt.
- Le dépôt inclut déjà des audits historiques sous `docs/audit/`; ils sont des indices et non une preuve d'état d'exécution actuel.

## Modules ERP inventoriés

Dashboard/analytics et événements; tickets/orders et transitions; stations, baies; laveurs, paie/commissions, planning/absences; clients, véhicules/catégories, fidélité/CRM; services, forfaits/tarifs; caisse, sessions, paiements, remboursements, dépenses, versements laveurs, clôtures/historique; inventaire; membres, rôles, permissions; SMS; abonnements/plans/demandes/paiements; support; administration globale; paramètres société; PWA; impression/export reçu/PDF; interface mobile; file offline de paiements.

À préserver sans régression. Leur état réel en production doit être vérifié; l'existence d'un écran ou d'une route seule ne prouve pas une fonctionnalité opérationnelle.

## Routes et contrats

L'inventaire complet méthodes/chemins est dans [API_INVENTORY.md](API_INVENTORY.md). Contrat frontend observé: `SessionContext` contient `tenantId`, `stationId`, `actorRole`, `actorEmail`; l'API transmet le contexte et un bearer token, tandis que les événements SSE incluent actuellement le token dans la query string. API utilisée par de nombreux écrans via `src/lib/api.ts`.

## Base et données

La migration initiale définit 23 tables (détails et réserves dans [DATABASE_INVENTORY.md](DATABASE_INVENTORY.md)). Aucun inventaire live/volume de données n'a été possible. Ne pas lancer de migration destructive ni supposer l'état réel de Neon.

## Sécurité — constats importants

- Auth Go `Login` ne vérifie pas le mot de passe; l'absence d'utilisateur aboutit à une identité SUPERADMIN de démonstration. `Signup`, `Refresh`, récupération/changement de mot de passe et logout ne constituent pas une intégration d'identité sécurisée.
- Le middleware JWT Go contient un callback de parsing qui retourne `nil, nil` et ne réalise pas la vérification JWKS cryptographique attendue; la routeur principal consulté ne monte pas `AuthMiddleware()`. Les endpoints app/admin vérifient un contexte mais le montage et l'identité ne sont donc pas fiables.
- Une URL JWKS est codée en dur dans le Go; ne pas la réutiliser. Le dépôt contient les anciens scripts/migrations Go qui doivent être inspectés avec soin pour secrets exposés; aucune valeur secrète n'est reproduite dans ce rapport. Prévoir rotation coordonnée des secrets concernés sans réécriture Git distante automatique.
- Le frontend persiste access/refresh tokens dans `sessionStorage` et considère comme valide une session basée sur les valeurs déclarées, sans identité stable `userId` ni permissions.
- Synchronisation offline stocke rôle/email (non preuve d'identité), sans `userId` dans l'opération. `actorRole` est transmis comme contexte; il ne doit pas autoriser côté serveur. Le purge automatique supprime les éléments SYNCED après 24h et CONFLICT après 7 jours, contrairement à une conservation sûre des conflits. IndexedDB v1 et fallback localStorage existent.
- Le flux SSE en query string expose potentiellement les bearer tokens aux journaux/historiques. À traiter lors du remplacement.
- Le schéma SQL initial active RLS sur 18 tables, mais ne définit dans ce fichier aucune `CREATE POLICY` et appelle `auth.tenant_id()` sans déclaration visible de `CREATE SCHEMA auth`; les index ne sont pas tous idempotents. Les cascades et plusieurs références sont présentes. L'isolation effective dépend d'autres DDL/du schéma live et doit être vérifiée avant toute utilisation; voir `DATABASE_INVENTORY.md`.

## Dépendances et exécution

Frontend déclaré : React/React DOM, Vite, TypeScript, Tailwind, PWA, Recharts, jsPDF, Framer Motion, Lucide, React Router. Il n'y a actuellement ni workspace backend Node ni dépendances Fastify/Drizzle/Zod/jose/Vitest/OpenAPI déclarées. CI exécute frontend et Go. Les node_modules sont absents dans l'environnement d'audit : `npm test` échoue (`tsc: not found`), `npm run build` échoue (`vite: not found`). Go n'est pas installé (`go: command not found`), donc les tests Go n'ont pas pu être exécutés. Aucune suite frontend de tests métier n'est configurée; le script `test` est seulement `tsc --noEmit`.

## Risques de migration

1. Authentification fictive et contrôle d'accès insuffisant : bloquant avant exposition publique.
2. Forte surface API ERP et contrats consommés directement par de nombreux écrans.
3. Caisse/ledger et idempotence exigent parité transactionnelle et tests PostgreSQL réels.
4. Données de production et migrations déjà appliquées inconnues; préserver d'abord, comparer avant toute migration.
5. Queue hors ligne préexistante : migration IndexedDB doit être rétrocompatible et ne pas perdre d'entrées.
6. Données multi-tenant, rôles anciens (`TENANT_ADMIN`, `STATION_MANAGER`) et nouveaux à mapper sans suppression.
7. Secret historique potentiel dans les scripts de migration : accès/provenance et rotation à coordonner.
8. Le build et les tests initiaux ne peuvent être qualifiés de réussis dans cet environnement.

## Plan

Voir [MIGRATION_PLAN.md](MIGRATION_PLAN.md). Priorité immédiate : baseline des contrats et schémas; fondation Node strictement en parallèle sans supprimer Go; tests de sécurité; migration domaine par domaine; bascule frontend; audit de parité; suppression Go seulement après preuve.

## Résultats de référence

| Vérification | Résultat |
|---|---|
| Baseline avant `npm ci`: `npm test` | Échec environnement : `tsc` absent |
| Baseline avant `npm ci`: `npm run build` | Échec environnement : `vite` absent |
| Après `npm ci`: `npm test` + `npm run build` | Réussis après inclusion de la fondation Node; build frontend avec avertissements Vite (chunk > 500 kB, configLoader natif) |
| Fondations Node: typecheck/tests/build backend | Réussis; 3 tests Fastify health/readiness |
| `npm audit --prefix backend-node` | 0 vulnérabilité après mise à niveau des outils et résolutions verrouillées |
| `go test ./...` | Non exécuté : Go absent |
| Inspection git | Dépôt propre à l'ouverture; aucune modification préalable |
| Accès base Neon | Non effectué; aucun secret ou `DATABASE_URL` utilisé |
