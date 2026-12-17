# Déploiement — guide de préproduction (fondation actuelle)

> Le backend Node est une fondation, pas encore un remplacement ERP prêt production. Ne le déployer que dans un environnement isolé/dev tant que les étapes ci-dessous ne sont pas validées. Aucun déploiement ni accès Neon distant n'a été effectué dans ce travail.

## Prérequis

- Node.js 22 (version CI).
- Dépendances frontend : `npm ci`.
- Dépendances backend : `npm ci --prefix backend-node`.
- Variables sécurisées fournies par l'environnement cible; aucune URL/secret de connexion n'est incluse dans le dépôt.

## Configuration

`.env.example` liste :

- `NODE_ENV`, `HOST`, `PORT`, `LOG_LEVEL`.
- `DATABASE_URL` PostgreSQL fournie par secret manager.
- `NEON_AUTH_BASE_URL`, `NEON_AUTH_JWKS_URL`, et selon configuration réelle `NEON_AUTH_ISSUER`, `NEON_AUTH_AUDIENCE`.
- `FRONTEND_URL` exact utilisé par CORS.
- Facultatif pour Vite local : `API_PROXY_TARGET`.

Production exige issuer/audience, URLs HTTPS Auth/UI et toutes les variables de base requises. Ne pas mettre les secrets `VITE_*` ni `DATABASE_URL` dans le bundle client. L'ID de projet Neon n'est pas une URL de connexion.

## Développement local

```sh
npm ci
npm ci --prefix backend-node
cp .env.example .env
# Renseigner DATABASE_URL et la configuration Auth uniquement depuis un stockage local sécurisé.
npm run dev:all
```

Le serveur Node refuse le démarrage si la configuration est absente/invalide. `/health` est la sonde liveness et `/ready` vérifie la connexion Drizzle/PostgreSQL. `/documentation` expose OpenAPI.

## Build et contrôles

```sh
npm test
npm run typecheck
npm run build
npm audit --prefix backend-node
```

CI exécute ces contrôles sur Node 22 et maintient encore le job Go jusqu'à la parité et au retrait contrôlé.

## État des migrations

`db:status` et `db:verify` sont des outils **en lecture seule**; ils utilisent `DATABASE_URL` localement fourni. `db:verify` vérifie les 23 tables du SQL initial dans `public`. Aucun modèle Drizzle complet ni migration ServLavAuto Node n'est livré à ce stade, puisque le DDL legacy réel n'a pas été réconcilié. Ne lancer ni `db:generate` ni `db:migrate` contre une base partagée/production avant revue du snapshot, backup vérifié, plan et validation explicite.

## Avant préproduction métier

1. Restaurer un snapshot récent et autorisé dans une base isolée.
2. Comparer les tables/colonnes/index/RLS visibles dans `DATABASE_INVENTORY.md` avec `information_schema`/catalogues PostgreSQL.
3. Identifier le DDL des memberships/RBAC, ledger, idempotence et toutes modifications historiques absentes du dépôt.
4. Valider l'URL JWKS/issuer/audience à partir de la configuration officielle du projet Neon Auth (pas de dérivation supposée).
5. Exécuter les tests d'intégration sur cette base restaurée; vérifier aucune écriture destructrice.
6. Ne basculer aucun client métier avant contrats et tests de parité.

## Limites actuelles

Pas de pipeline de déploiement cloud configuré, pas de secret Neon fourni, aucune connexion ou migration de données distante, aucun endpoint ERP migré, et le backend Go reste requis pour les fonctionnalités existantes.
