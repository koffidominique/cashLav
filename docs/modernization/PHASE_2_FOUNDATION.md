# Phase 2 — fondation backend Node.js (état)

## Livré

- Backend autonome `backend-node`, Fastify 5 et TypeScript strict.
- Config Zod pour environnement, port/host, URLs PostgreSQL/Auth, JWKS, issuer/audience, frontend et niveau de logs. `DATABASE_URL` doit être une URL PostgreSQL. Production exige issuer/audience; JWKS HTTPS est vérifié au boot.
- Chargement dotenv depuis le `.env` partagé à la racine ou `backend-node/.env` (variables du processus prioritaires). `.env.example` n'a que des valeurs vides/fictives.
- Connexion `@neondatabase/serverless` Pool, Drizzle ORM Neon. Les queries membership passent par Drizzle et les paramètres positionnels sont traduits en valeurs liées; tests dédiés empêchent l'injection/interpolation directe. Readiness utilise `db.execute(SELECT 1)` via Drizzle.
- Fastify Pino intégré, gestion centralisée des erreurs avec réponse non sensible, Helmet, CORS restreint à `FRONTEND_URL`, rate-limit, body limit, OpenAPI/Swagger, health/readiness, fermeture propre.
- Config Drizzle Kit orientée vers `migrations/drizzle`; commandes DB pour générer/appliquer, lire le statut d'application et vérifier la présence des 23 tables principales du SQL initial. Les commandes de vérification requièrent un `DATABASE_URL` fourni par l'environnement et n'ont pas été exécutées sur une base distante.
- CI Node ajoutée sans retirer le job Go existant : typecheck, tests, build, audit de dépendances. Go reste requis temporairement jusqu'à la phase de parité/retrait.

## Scoping et limite de schéma

Aucune migration Drizzle n'est générée et aucune table n'est déclarée comme source Drizzle pour l'instant. Le fichier 001 ne suffit pas à décrire le schéma live; le `DATABASE_INVENTORY.md` note aussi des tables legacy manquantes au dépôt et des avertissements RLS. Lancer des migrations ou construire les modèles depuis une base incomplète serait dangereux. La fondation démarre seulement si les variables d'environnement requises sont valides; elle n'est pas connectée au projet Neon faute d'identifiants de connexion autorisés fournis.

## Vérifications locales

- `npm test`: 23 tests passent, incluant frontend typecheck et tests backend.
- `npm run build`: frontend et backend réussis.
- `npm audit --prefix backend-node`: 0 vulnérabilité.
- `git diff --check`: réussi.
- Le build frontend affiche toujours les avertissements Vite connus (`__dirname` et chunks >500 kB).

## Étapes restantes de la phase

1. Fournir les variables de développement/préproduction via le mécanisme secret approprié; ne pas coller de secrets dans Git/chat.
2. Tester `/ready`, `db:status`, `db:verify` sur une base de développement restaurée.
3. Réconcilier le dump avec toutes les migrations historiques et définir ensuite les schémas Drizzle et premières migrations additifs.
4. Valider l'exécution CI dans GitHub; le workflow Go est conservé délibérément pour la période de coexistence.
