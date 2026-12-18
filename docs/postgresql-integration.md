# PostgreSQL : tests d'intégration isolés

La CI démarre un service PostgreSQL 16 **jetable**, initialise les migrations SQL 001 à 009 puis exécute les tests caisse, concurrence et parcours complet sur de vraies connexions TCP. Ces tests ne valident ni Neon Auth, ni les droits SQL d'un utilisateur applicatif restreint (la CI utilise le propriétaire de la base), ni les schémas et données d'une base existante. La branche Drizzle reste distincte et non réconciliée avec ces migrations.

## Exécution locale

1. Créer une base PostgreSQL **vide et jetable** nommée exactement `servlavauto_test` sur `127.0.0.1`, `localhost` ou `::1`. Les tests y écrivent des données, créent temporairement un trigger et peuvent désactiver le trigger du journal pendant leur nettoyage. Ne jamais utiliser une base partagée ou de production.
2. Installer les dépendances : `npm ci --prefix backend-node`.
3. Fournir `TEST_PG_URL` par variable d'environnement locale. Aucune URL ni secret n'est enregistré dans le dépôt. Les scripts refusent un hôte distant, un autre nom de base ou des paramètres d'URL.
4. Sur cette base vide uniquement : `npm --prefix backend-node run db:prepare-test`. Le script refuse une base contenant des tables ou des schémas applicatifs et applique les migrations dans une transaction. Il ne modifie pas le journal Drizzle et n'est pas un outil de migration de déploiement.
5. `npm --prefix backend-node run test:postgres`. Cette commande exige `TEST_PG_URL` et active systématiquement les deux suites : elle ne peut pas réussir en les ignorant. Relancer uniquement les tests est possible sans réappliquer les migrations. Pour réinitialiser, recréer une base jetable vide ; le script ne supprime rien.

Les scénarios couvrent notamment : deux onboardings concurrents et un rollback, le rejeu d'une clé de ticket, la contention sur une baie et sur un stock, une ouverture de caisse concurrente et le double encaissement, les transitions tickets/baies, la maintenance, l’affectation exclusive des laveurs, l’annulation (libération baie/laveur, paiement refusé), les SMS simulés déclenchés une seule fois par ticket, la tarification des options et la fidélité/CRM jusqu’à l’encaissement (`tests/postgres-journey.test.ts`), et les cinq scénarios caisse réseau. Des tests PGlite complètent cette couverture mais ne remplacent pas les tests réseau.

## Audit du schéma d'une base existante (lecture seule)

`DATABASE_URL=... npm --prefix backend-node run db:verify` interroge `information_schema` et vérifie la présence des 29 tables et de toutes les colonnes requises par le parcours complet (dont `wash_tickets.cancel_reason`, CRM, SMS, options, RBAC et caisse). Le script n'écrit rien ; il sort avec le code 1 et liste les manques. Exécuter cet audit **avant** toute candidature de migration (notamment 009) sur une base préexistante ou de production, appliquer les migrations via la procédure documentée de l'opérateur, puis relancer l'audit pour confirmer. Aucune de ces migrations n'a été appliquée à une base externe par le projet.

Le fournisseur local utilisé lors de cette exécution était PostgreSQL 19.0 sur une base jetable ; le job GitHub Actions cible PostgreSQL 16 et reste à confirmer après exécution sur GitHub. L'application du schéma à Neon ou à une base préexistante exige toujours un audit, une procédure de migration et une validation séparée.

## Validation navigateur du parcours complet

Le harness `scripts/e2e/` exécute le parcours complet dans un vrai Chromium contre le serveur Fastify réel (jamais contre le serveur Express de démonstration) :

- `make-tls-certs.sh` génère un certificat local, `mock-neon-auth.mjs` simule Neon Auth en HTTPS avec JWKS RS256 persistant (`/v1/config`, `/signup`, `/token`, `/refresh`, `/recover`, `/password`, `/logout`, `/user`, `/jwks`). L'API doit démarrer avec `NEON_AUTH_BASE_URL`/`NEON_AUTH_JWKS_URL` vers ce mock, `NODE_TLS_REJECT_UNAUTHORIZED=0` (certificat auto-signé) et `TICKETS_WRITES_ENABLED=true`.
- `seed-policy.mjs` pose la politique `onboarding_policy` et les entitlements STARTER complets ; `browser-journey.mjs` les ré-applique aussi au démarrage car `test:postgres` ré-initialise les plans à chaque exécution.
- `browser-journey.mjs` (190 lignes) + `journey-db.mjs` : inscription → onboarding 3 étapes → workspace → seed opérateur (forfaits, baie, laveur, option tarifée, stocks/consommables) → activation passerelle SMS et envoi test → ouverture de caisse → commande avec option/baie/laveur → transitions avec SMS automatique visible → encaissement « Compte exact » → commande en file → annulation → fiche CRM → assertions SQL (payé `PAYE_ESPECES`, `options_price_fcfa`, `extra_options`, `cancel_reason`, `wash_count`, SMS dédup `GATEWAY_TEST` + `AUTO_VEHICLE_READY`, entrée `PAYMENT_IN`, baie libérée).
- Prérequis navigateur : `npm install --no-save playwright-core @sparticuz/chromium`, extraction des bibliothèques `al2023.tar.br` vers `/tmp` (voir l'en-tête du script), Vite en dev sur le port 3000 avec `API_PROXY_TARGET` vers l'API, Chromium lancé avec `LD_LIBRARY_PATH=/tmp/lib`.

Résultat de référence : **17/17 étapes**, exécuté plusieurs fois de suite. Le parcours utilise un mock d'authentification : le fournisseur Neon Auth réel, les droits SQL d'un utilisateur restreint et le schéma de production restent à valider séparément. Le serveur Fastify lit et écrit PostgreSQL via `pg` (Pool TCP, TLS forcé sur les hôtes `*.neon.tech` sans `sslmode`) ; le driver `@neondatabase/serverless` ne fonctionne pas sur un TCP brut et a été retiré de `config/database.ts`, `server.ts` et `db-status.ts`.
