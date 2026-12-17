# Plan de migration ServLavAuto 2.0

Stratégie progressive, préservation (« expand-and-contract ») et maintien du Go jusqu'à parité vérifiée. Aucun accès ou changement de base de production n'est inclus dans ce plan.

| Étape | Contenu | Sortie vérifiable / porte de sortie |
|---|---|---|
| 0 Audit / préparation (Phase 1 du cahier des charges) | Architecture, fonctionnalités, contrats API, SQL disponible, risques et résultats initiaux | **Terminé au niveau dépôt**: 5 inventaires ci-dessous; les DDL et tests live Neon restent conditionnés à un snapshot autorisé |
| 1 Fondation Node (Phase 2 du cahier des charges) | `backend-node` TS strict, Fastify, env Zod, Drizzle/Neon, OpenAPI, health/readiness | **Fondation locale en place**, pas de build de production connecté à Neon ni de migration |
| 2 Auth/RBAC (Phase 3 du cahier des charges) | JWT jose, identity, membership DB, RBAC et adapter frontend | **Partiel**: JWT/session/repository, politique pure et guard générique `requirePermission` codés; station scope fail-closed; Le guard `requirePermission` est appliqué aux routes métier `/api/v1/tickets` et `/api/v1/app/analytics/overview` (plus les contrôles payload tenant/station explicites) ; le frontend n'est pas encore basculé; validation DDL Neon requise |
| 3 Domaine par domaine | Clients/véhicules/catalogue, tickets, stations/baies/laveurs/planning, caisse/ledger, stocks, analytics, SMS, abonnement/support/admin | Contrat documenté + tests de parité et bascule frontend pour chaque domaine |
| 4 Offline | Migration IndexedDB compatible, attribution user/tenant/station, idempotence PG, conflits, coordination multi-onglets | **Partiel**: replay limité au contexte tenant/station/email actif; conflits conservés; pas d'identifiant utilisateur vérifié ni d'idempotence PG ou coordination inter-onglets. Voir `PHASE_4_OFFLINE.md`. |
| 5 Retrait Go | Suppression après recherche de toutes références, parité, migration des scripts et CI | **Bloqué — audit seulement**: 23 fichiers Go suivis, 91 routes Go inventoriées, aucune parité métier Node démontrée; ne rien retirer avant les sign-offs de `GO_RETIREMENT_GATE.md`. Go absent du workspace, tests Go non exécutables. |
| 6 Stabilisation | Régression ERP, sécurité, performance, accessibilité, runbooks | Rapport de tests réel et limitations explicites |

## Garde-fous

- Le code actuel Go demeure la source de contrat jusqu'à la bascule testée; ne pas le supprimer au début.
- Pas de reset, seed destructif, migration de données distante, rotation de secrets ou déploiement de production par cet agent sans procédure/autorisation explicite.
- Un identifiant projet Neon n'est pas une chaîne de connexion. `DATABASE_URL` et valeurs Neon Auth doivent provenir de secrets sécurisés d'environnement.
- Toute migration de schéma suit add → backfill vérifié → lecture/écriture compatibilité → contrainte → retrait uniquement après validation.
- La migration de l'IndexedDB existante doit garder les anciennes entrées lisibles; les conflits ne sont pas purgés silencieusement.
- La fermeture d'une phase exige tests et analyse de parité, pas seulement compilation.

## Avancement de la phase 2 (fondation backend)

Installations npm réalisées; `backend-node` contient Fastify, configuration Zod, adaptateur Neon/Drizzle, OpenAPI, Pino Fastify, contrôles Helmet/CORS/rate-limit, sondes health/readiness, TypeScript strict et Vitest. La configuration Drizzle ne contient volontairement pas de modèle de table et aucune migration n'a été générée : le schéma historique incomplet doit être réconcilié avant.

Scripts disponibles : `dev:frontend`, `dev:backend`, `dev:all`, `build:frontend`, `build:backend`, `typecheck`, `typecheck:backend`, `test`, `test:backend`, `db:generate`, `db:migrate`, `db:status`, `db:verify`, `db:check-migrations`. `npm run build` construit frontend puis backend; `npm test` exécute le typecheck frontend et les tests backend.

Vérifications courantes : `npm test` réussi (typecheck frontend + 23 tests Vitest); `npm run build` réussi (Vite + TypeScript backend); audit backend 0 vulnérabilité. Les tests PostgreSQL/Neon live ne sont pas exécutés. Le build Vite conserve deux avertissements non bloquants (API configLoader natif autour de `__dirname`; chunks principaux dépassant 500 kB).

**Non implémenté à ce stade :** flows de connexion Neon Auth, guards RBAC branchés aux routes métier, permissions de modification via API, routes métier, migrations de données, sync offline, bascule API frontend et suppression Go. Le endpoint auth/session charge les memberships et permissions courants depuis le PostgreSQL legacy, mais reste à vérifier sur préproduction. La vérification cryptographique JWT de base et la route d'identité seule ont été ajoutées; voir `AUTHENTICATION_SECURITY.md`. Aucun secret `DATABASE_URL` ou paramètre Neon n'est fourni; aucun serveur connecté à la base n'a été lancé.

## Prochaine étape

Cartographier le DDL complet, y compris les tables référencées dans handlers/migrations Go et les structures déjà appliquées en préproduction, puis concevoir une migration de préservation vérifiable avant l'intégration d'authentification et des domaines métier.
