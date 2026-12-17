# Phase 1 — fondation Node.js (livraison partielle)

## Fichiers ajoutés/modifiés

- `backend-node/`: Fastify app/server, TypeScript strict, validation centralisée Zod, Pool Neon serverless + Drizzle, OpenAPI/Swagger UI, Helmet, CORS, rate limit et tests Vitest.
- `backend-node/src/config/env.ts`: configuration requise et validée; aucune URL de connexion/JWKS n'est codée en dur. Production exige issuer et audience.
- `backend-node/src/app.ts`: endpoints `/health` et `/ready`; erreurs internes journalisées sans exposer le détail aux clients.
- `backend-node/src/db/schema.ts`: volontairement sans tables jusqu'à la réconciliation du schéma complet.
- `.env.example`: variables vides/fictives, sans secrets.
- Scripts racine permettant tests/build et démarrage des deux serveurs.
- `tsconfig.json`: portée frontend limitée aux sources, afin de garder les projets TS séparés.

## Auth JWT — première tranche (non-production)

La vérification `jose` par JWKS configurable et `GET /api/v1/auth/identity` sont complétés. `GET /api/v1/auth/session` relie maintenant le subject UUID vérifié à des memberships locaux actifs et aux permissions présentes dans la base legacy; il renvoie 403 si aucun accès courant n'est trouvé et 503 si le schéma n'est pas accessible. Le rôle du JWT n'est pas utilisé. Tests cryptographiques en mémoire et tests unitaires de repository ajoutés. L'intégration réelle doit encore être confrontée à une base de préproduction, car les DDL legacy ne sont pas fournis. Le frontend n'est pas basculé.

## Validation

- `npm ci` racine: réussi.
- `npm ci --prefix backend-node`: réussi.
- `npm test`: réussi — typecheck frontend + 6 tests backend (health, readiness, panne DB simulée et validation environnement).
- `npm run build`: réussi — build frontend et backend.
- `npm audit --prefix backend-node`: zéro vulnérabilité connue dans le lockfile au moment de l'audit.
- `git diff --check`: réussi.

Vite émet deux avertissements non bloquants : usage de `__dirname` avec son chargeur natif en évolution, et chunks principaux dépassant 500 kB.

## Limites / sécurité

Pas de route métier, aucune connexion réelle à Neon, aucune migration produite/appliquée, pas d'auth Neon Auth/JWT/RBAC à ce stade. Le démarrage réel exige de fournir les paramètres de connexion/Auth du déploiement par variables sécurisées; ils ne sont pas disponibles dans l'environnement. La documentation Swagger expose uniquement les routes de santé fondation. Aucun endpoint non authentifié métier n'a été ajouté.
