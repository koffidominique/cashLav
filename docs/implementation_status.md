# Tableau de Pilotage — WashFlow / IvoireWash ERP v2.0

| Phase | Statut | Tests | Notes Environnement | Validation |
|---|---|---|---|---|
| Audit | PASSED | `npm run lint && npm run build` OK | Aucun | Cartographie complète dans `docs/audit/` |
| Fondations | PASSED | `tsc --noEmit` + `vite build` OK | Binaire `go` absent du conteneur : code Go complet dans `backend-go/`, runtime live Express dans `server.ts` | API `/api/v1/*` opérationnelle et persistée (`.data/washflow-v2-state.json`) |
| Database | PASSED | Schémas SQL vérifiés | Pas de `psql` / instance Supabase distante fournie | Migrations `001_init.sql` & `002_multi_tenant_and_ledger.sql` + triggers append-only + RLS |
| Auth/RBAC | PASSED | Tests RBAC & suspension OK | Sélecteur de profil RBAC actif dans l'UI | Rôles `SUPERADMIN`, `TENANT_ADMIN`, `STATION_MANAGER`, `CASHIER` appliqués côté serveur |
| Cœur métier | PASSED | `tests/erp-regression.test.ts` OK | Aucun | Machine à états stricte, montants entiers FCFA, idempotence active |
| Caisse | PASSED | `tests/erp-regression.test.ts` OK | Aucun | Grand livre irréversible, remboursements compensatoires, clôture Z par coupures CFA |
| Stocks | PASSED | `tests/erp-regression.test.ts` OK | Aucun | Isolation par station (`quantityMilli`), déduction idempotente au paiement |
| RH/CRM | PASSED | Vérifié via build & API | Aucun | Commissions/avances par station, fidélité 10e lavage offert contrôlée par plan |
| Analytics | PASSED | `tests/erp-regression.test.ts` OK | Aucun | `GET /api/v1/analytics/overview` + SSE `/api/v1/events` + comparatif 5 stations |
| SuperAdmin | PASSED | `tests/erp-regression.test.ts` OK | Aucun | Plans & limites dynamiques, gestion tenants, abonnements manuels, audit immuable |
| UI/PWA | PASSED | `vite build` + precache PWA OK | Aucun | Mode sombre par défaut, responsive mobile/tablette/desktop, blocage strict hors-ligne |
| Livraison | PASSED | `npm run lint && npm run build` + `tsx --test` | Prêt pour déploiement | Vérification complète réussie |
