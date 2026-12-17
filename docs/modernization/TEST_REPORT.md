# Rapport de tests intermédiaire — phase fondation et identité

Date: 2026-12-17. Ce rapport couvre uniquement le code présent; aucun test de base réelle Neon, flux d'auth fournisseur, parcours caisse ou migration SQL n'a été exécuté.

| Commande | Résultat |
|---|---|
| `npm test` | Réussi: TypeScript frontend + 23 tests backend |
| `npm run build` | Réussi: Vite frontend + TypeScript backend |
| `npm audit --prefix backend-node` | 0 vulnérabilité rapportée |
| `git diff --check` | Réussi |

Les tests backend couvrent validation de configuration, health/readiness, erreurs DB simulées, binding SQL Drizzle paramétré, JWT RS256 correct/incorrect, expiration, issuer/audience, token absent, session sans membership, mapping de rôles, autorisation de scope, changements de permissions et refus fermé du repository PostgreSQL simulé.

Limites: le repository n'a pas été exécuté contre PostgreSQL; les migrations legacy RBAC/membership sont référencées par Go mais leur DDL n'est pas dans `migrations/`. Les tests utilisent donc un executor simulé pour le repository. Vite affiche les avertissements de chunk >500 kB et de `__dirname` avec le chargeur natif.
