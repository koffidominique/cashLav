# Serveur de démonstration et production

`npm run dev` démarre le serveur Express de démonstration : les données et sessions sont en mémoire et disparaissent au redémarrage. Il est réservé au développement et refuse de démarrer avec `NODE_ENV=production`. Les comptes et données de démonstration ne doivent pas être utilisés avec des données réelles.

Les routes non publiques exigent une session valide ; les routes SuperAdmin exigent le rôle correspondant. Ces garde-fous ne constituent pas une implémentation complète de RBAC ou une garantie de sécurité pour un déploiement exposé.

Pour le backend de production, utiliser le serveur Fastify dans `backend-node`, avec ses variables d'environnement, PostgreSQL et Neon Auth configurés. Servir le frontend compilé séparément et acheminer `/api` vers Fastify. Vérifier les routes disponibles et la configuration avant déploiement : les fonctionnalités du serveur de démonstration ne sont pas toutes nécessairement disponibles sur Fastify.

La CI vérifie le serveur Express par `npm run typecheck:express` et `npm run test:express`. Les tests d'intégration de caisse PostgreSQL restent conditionnés à une base dédiée (`CASH_TEST_DATABASE_URL` et `RUN_CASH_INTEGRATION=1`).
