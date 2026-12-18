# Phase 0 — Inventaire du Dépôt & Diagnostic Technique (mis à jour le 18 décembre 2026)

## 1. Environnement constaté (mis à jour le 18 décembre 2026)
- **Répertoire** : `/Users/melvyn/projetSass/ServL` (dépôt git initialisé)
- **Runtimes disponibles** : Node.js 22, npm, bun, Vite 5, React 19, TypeScript 5, Tailwind CSS v4
- **Outils** : Go absent (`go version` introuvable), client PostgreSQL absent
- **Baseline initiale** : `npm run lint` (tsc --noEmit) et `npm run build` (vite build + vite-plugin-pwa) passent avec 0 erreur

## 2. Cartographie fonctionnelle initiale (mise à jour 18 décembre 2026)

| Fonctionnalité | État constaté | Localisation | Action requise |
|---|---|---|---|
| Authentification & RBAC | Partiel | `backend-node/src/modules/auth/`, `src/lib/api.ts`, guards `requirePermission` | Documenter les guards existants ; migrer vers RBAC dynamique PostgreSQL (voir `role_permission_audit.md` ciblage OWNER/MANAGER) |
| Multi-tenant & Multi-stations | Présent | `src/types/erp.ts`, `src/server/store.ts`, API `/api/v1/tenants`, `/api/v1/stations` | Vérifier l'isolation par `stationId` sur toutes les routes ; ajouter tests de cross-station |
| Grand livre financier irréversible | Partiel | `backend-node/src/modules/cash/` | Remplacer les compteurs mutables par écritures append-only avec `Idempotency-Key` ; migration `002_node_tickets_numbering_idempotency.sql` en cours |
| Caisse espèces & Clôture Z | Présent | `backend-node/src/modules/cash/` | Ajouter comptage par coupures CFA, remboursements justifiés, isolation par station |
| Commandes & Baies | Présent | `backend-node/src/modules/orders/`, `backend-node/src/modules/bays/` | Ajouter clés d'idempotence, isolation station, transitions strictes |
| Stocks & Consommables | Présent | `backend-node/src/modules/inventory/` | Isoler par station et garantir déduction idempotente par événement |
| Dashboard Analytique | Partiel | `src/components/InteractiveCharts.tsx`, `GET /api/v1/analytics/overview` | Déplacer calculs vers API Node + SSE temps réel ; comparer avec 5 stations |
| Portail SuperAdmin & Plans SaaS | Partiel | `backend-node/src/modules/admin/`, routes `/api/v1/admin`, `/api/v1/superadmin` | Créer moteur centralisé d'entitlements configurables ; compléter interface `/admin` |
| PWA & Mode Hors-Ligne | Présent | `vite.config.ts`, `src/components/OfflineIndicator.tsx` | Bloquer écritures financières hors-ligne ; ajouter clés d'idempotence |
| **Backend Go** | **Non présent dans ce dépôt** | *(anciennement `backend-go/`, supprimé)* | Documenter les 91 routes Go extraites dans `docs/modernization/GO_ROUTES_MATRIX_EXTRACTED.md` et `API_INVENTORY.md` ; planifier migration Node ou préservation tant que Go n'est pas rétabli |

## 3. Risques et Dette Technique identifiés
1. **Absence de grand livre immuable** : les soldes de caisse étaient incrémentés en place sans journal d'écritures ni remboursements compensatoires. *En cours de correction via migration PostgreSQL `002_node_tickets_numbering_idempotency.sql`.*
2. **Calculs analytiques côté client** : risque de divergence si la pagination ou le cache partiel est actif. *À corriger en déplaçant les calculs vers l'API backend.*
3. **Architecture double backend** : coexistence ancienne Express + Go non présente. *Voir matrice d'extraction des 91 routes Go dans `docs/modernization/API_INVENTORY.md`.*
4. **Risque de double soumission réseau** : absence de clé `Idempotency-Key` sur création de commande et encaissement. *En cours d'ajout via entête Idempotency-Key sur les routes POST critiques.*
