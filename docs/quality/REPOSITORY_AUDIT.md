# Audit de départ — 17 décembre 2026

## Périmètre et méthode

HEAD initiale `5893d13609cb09e5e426c8b4b6fc1a5f7266e4dc`, branche de travail Arena. Arbre propre au départ. Après récupération de l'historique, la révision demandée `28062c8` est son parent direct : seul `PROMPTMASTER.md` a été ajouté depuis. La révision `28062c8^` conserve le backend Go et l'ancienne interface comme références historiques, sans réintroduction. Les documents `docs/modernization/` décrivent des phases antérieures et ne sont pas une preuve de l'état actuel.

L'inspection est ciblée sur les points bloquants, pas encore un audit exhaustif de tous les fichiers, fonctions, dépendances circulaires ou parcours. Aucun accès à Neon, aucune migration, aucun déploiement ni recette utilisateur n'ont été réalisés.

## Constat actuel

- React/Vite/PWA et backend Node/Fastify/Drizzle coexistent avec des migrations SQL historiques. `src/lib/api.ts` est une façade consommée largement : ses exports doivent rester compatibles lors de sa décomposition.
- `src/App.tsx` est incomplet et syntaxiquement invalide (notamment `return (...)`); le typecheck et le build frontend échouent dès la baseline. L'ancienne version à `28062c8^` comporte 1 606 lignes physiques ; la restaurer sans vérifier les changements simultanés d'authentification, API et composants serait risqué.
- `backend-node/src/app.ts` n'enregistre que quelques routes. La création de ticket renvoie un identifiant fixe sans créer de ticket ; analytics et snapshot retournent aussi des données fictives. `server.ts` ne passe pas la base métier à `buildApp`. Les tests existants ne démontrent pas la persistance de ces routes. **Ne pas utiliser ces opérations en production.**
- `backend-node/src/modules/cash/cash-service.ts` contient des réponses et montants fictifs ; aucune référence au service depuis les autres fichiers backend n'a été trouvée. La présence de l'interface caisse n'établit pas une caisse fonctionnelle. Conserver l'historique Go comme référence de contrats avant toute réimplémentation transactionnelle.
- Authentification/JWT et RBAC possèdent des tests unitaires ; la configuration et les parcours Neon réels, les permissions effectives et l'isolation des données restent à vérifier en intégration. Les migrations appliquées et l'état RLS réel sont inconnus.
- Aucun test frontend métier autonome n'est déclaré : `npm test` lance le typecheck frontend puis les tests backend.

## Validation de référence

Node 22.22.3 ; `npm ci` et `npm ci --prefix backend-node` réussis (audit npm affiché : 0 vulnérabilité chacun). `npm run typecheck:backend` et `npm run build:backend` réussis ; `npm run test:backend` : 38 tests réussis. `npm run typecheck` et `npm run build:frontend` échouent sur la syntaxe de `src/App.tsx`. Les tests passent avec mocks et ne constituent pas une preuve d'intégration PostgreSQL ou d'un parcours ERP complet.
