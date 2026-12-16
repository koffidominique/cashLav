# Phase 0 — Inventaire du Dépôt & Diagnostic Technique

## 1. Environnement constaté
- **Répertoire** : `/app/applet` (pas de dépôt `.git` initialisé dans le conteneur sandbox).
- **Runtimes disponibles** : Node.js 22, npm/tsx, Vite 8.4.4, React 19, TypeScript 7, Tailwind CSS v4.
- **Outils absents du conteneur** : binaire `go` (`NO_GO_BINARY`), client `psql` (`NO_PSQL`).
- **Baseline initiale** : `npm run lint` (`tsc --noEmit`) et `npm run build` (`vite build` + `vite-plugin-pwa`) passent avec 0 erreur.

## 2. Cartographie fonctionnelle initiale

| Fonctionnalité | État constaté | Localisation | Action requise |
|---|---|---|---|
| Authentification & RBAC | Absent | — | Implémenter contexte utilisateur/rôle (`SUPERADMIN`, `TENANT_ADMIN`, `STATION_MANAGER`, `CASHIER`) et middlewares serveur |
| Multi-tenant & Multi-stations | Absent (mono-station) | `src/types/erp.ts`, `src/server/store.ts` | Ajouter `tenants`, `stations` (5 stations démo), isolation stricte par `stationId` |
| Grand livre financier irréversible | Partiel (compteurs mutables) | `server.ts` | Remplacer par `cash_ledger_entries` append-only, remboursements compensatoires, entiers stricts, `Idempotency-Key` |
| Caisse espèces & Clôture Z | Implémenté (mono-station) | `src/components/CashRegisterView.tsx` | Ajouter comptage par coupures CFA, remboursements justifiés, isolation par station |
| Commandes & Baies | Implémenté (mono-station) | `src/components/BaysQueueView.tsx` | Ajouter clés d'idempotence, isolation station, transitions strictes |
| Stocks & Consommables | Implémenté (mono-station) | `src/components/InventoryView.tsx` | Isoler par station et garantir déduction idempotente par événement |
| Dashboard Analytique | Calculé côté client | `src/components/InteractiveCharts.tsx` | Déplacer tous les calculs vers `GET /api/v1/analytics/overview` + SSE temps réel + comparatif 5 stations |
| Portail SuperAdmin & Plans SaaS | Absent | — | Créer `/superadmin` + moteur centralisé d'entitlements configurables |
| PWA & Mode Hors-Ligne | Manifest + SW actifs | `vite.config.ts`, `src/components/OfflineIndicator.tsx` | Bloquer strictement les écritures financières hors-ligne et ajouter clés d'idempotence |
| Backend Go & Supabase | Squelette initial | `backend-go/` | Enrichir avec migrations `001`–`008` RLS, package `ledger`, `entitlements`, `analytics` et tests Go |

## 3. Risques et Dette Technique identifiés
1. **Absence de grand livre immuable** : le solde de caisse était incrémenté en place sans journal d'écritures ni remboursements compensatoires.
2. **Calculs analytiques côté client** : risque de divergence si la pagination ou le cache partiel est actif.
3. **Mono-station** : impossible de comparer plusieurs stations d'une même entreprise.
4. **Risque de double soumission réseau** : absence de clé `Idempotency-Key` sur création de commande et encaissement.
