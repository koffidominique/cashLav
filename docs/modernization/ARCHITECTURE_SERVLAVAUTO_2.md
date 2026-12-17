# Architecture ServLavAuto 2.0 — cible et état actuel

## Cible

React/TypeScript PWA demeure le client. Les requêtes HTTP passent par l'API Fastify versionnée. Fastify compose plugins transverses (sécurité, validation, logs, auth, DB) et modules métier organisés en routes → schémas Zod → services → repositories Drizzle. Neon PostgreSQL est l'autorité données et transactions; Neon Auth fournit l'identité, vérifiée côté API avec jose. Un repository métier local établit tenant/station/membership/rôle/permissions; le serveur valide chaque opération. La file offline est cliente persistante, mais le serveur reste autorité finale et impose idempotence/conflits en DB.

## État déployable aujourd'hui

- Frontend existant demeure inchangé dans ses appels métier, encore dirigés vers le backend Go historique.
- `backend-node` fournit Fastify, endpoints de santé, documentation OpenAPI, sécurité initiale, configuration Neon et Drizzle. Auth JWT et résolution legacy de memberships sont des tranches pilotes; aucune route métier migrée.
- Go reste dans le dépôt et la CI pendant la migration; aucune suppression prématurée.
- Le modèle Drizzle applicatif reste non déclaré tant que le schéma live et les migrations non suivies ne sont pas reconciliés.
- Aucun secret/endpoint Neon supposé; `DATABASE_URL`, issuer, audience et JWKS sont injectés par environnement sécurisé.

## Modules backend à créer progressivement

`auth`, `users`, `tenants`, `stations`, `members`, `roles`, `permissions`, `customers`, `vehicles`, `services`, `packages`, `tickets`, `washing-bays`, `washers`, `planning`, `cash`, `expenses`, `ledger`, `inventory`, `analytics`, `subscriptions`, `notifications`, `synchronization`, `superadmin`. Chaque module reçoit un contrat API/documentation, validation d'entrée, service et repository, puis tests de domaine et d'intégration avant la bascule frontend.

## Sécurité et résilience

- Middleware JWT vérifie signature, expiration et issuer/audience configurés.
- Autorisation chargée du PostgreSQL local à chaque requête sensible; refus par défaut.
- Requêtes paramétrées via Drizzle; tenant/station explicitement validés.
- Finances en transactions atomiques, idempotence contrainte côté DB et audit append-only.
- RLS historique non considéré comme suffisant avant audit de policies et du rôle de connexion.
- Les endpoints `/health` et `/ready` distinguent liveness de disponibilité PostgreSQL.

## Flux de transition

`React → Go` reste inchangé jusqu'au port par domaine. Les routes Node et contrats sont testés en parallèle; les écrans basculent progressivement uniquement après preuve de parité. Le retrait Go est un jalon tardif, après recherches de références, tests d'acceptation et CI/déploiement Node-only.
