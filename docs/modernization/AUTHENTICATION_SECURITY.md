# Authentification — implémentation progressive

## Lot 3 — Analytics overview porté côté Node (2026-12-17)

- `GET /api/v1/app/analytics/overview` porté depuis `backend-go/internal/handlers/analytics.go` vers `src/modules/analytics/analytics-service.ts` : KPIs (CA généré, encaissements, remboursements, dépenses, net de caisse, commissions laveurs, marge estimée, baies actives, file d'attente), série journalière `generate_series`, mix catégories, leaderboard laveurs et comparatif inter-stations.
- Tous les montants restent des entiers FCFA stricts (`Math.trunc`), zéro calcul financier dans le navigateur. Scope station par défaut ; `station=ALL` réservé à OWNER/SUPERADMIN (403 `CROSS_STATION_DENIED` sinon).
- Route protégée par `app.authenticate` + `requirePermission('analytics.view')` ; le scope est revalidé contre les memberships PostgreSQL (403 `TENANT_SCOPE_DENIED` / `STATION_MISMATCH`), les en-têtes client `x-actor-role` sont ignorés.
- Tests ajoutés : refus anonyme/hors tenant, refus inter-stations cashier, payload station-scope complet, OK OWNER en scope tenant.
- Non porté dans ce lot : SSE `GET /api/v1/events` (broker temps réel Go) et `series` de caisse par jour — prévus avec le domaine caisse.

## Lot 2 — RBAC branché aux premières routes métier (2026-12-17)

- `POST /api/v1/tickets` et `GET /api/v1/stations/:stationId/snapshot` exigent maintenant un bearer token vérifié **et** une autorisation RBAC calculée côté serveur (`requirePermission` avec permissions `tickets.create` / `tickets.view`), sur memberships PostgreSQL rechargés à chaque requête.
- Le scope attendu provient des en-têtes `x-tenant-id` / `x-station-id`; toute divergence (tenant, station, permission absente, membership inactif) renvoie 403 fail-closed (`TENANT_SCOPE_DENIED`, `STATION_MISMATCH`, `PERMISSION_DENIED`). Les rôles/permissions fournis par le client (dont `x-actor-role`) sont ignorés.
- Tests de régression ajoutés : refus hors tenant, refus sans permission, 401 sans token et 403 hors périmètre station.
- Routes non encore couvertes par le guard : workspace, options, caisse, stocks, analytics — à brancher domaine par domaine (étape 3 du plan de migration).

## Réalisé dans ce lot

- Backend Node vérifie les JWT via `jose` et `createRemoteJWKSet`, avec l'URL JWKS exclusivement issue de `NEON_AUTH_JWKS_URL` (aucun host/key hardcodé).
- Algorithmes limités à RS256, ES256 et EdDSA; la signature et les claims temporels sont validés par jose. Le claim `sub` non vide et l'expiration sont obligatoires.
- `issuer` et `audience` sont comparés lorsque configurés; la configuration de production les exige.
- Clé JWKS doit utiliser HTTPS. Un resolver local injectable permet les tests cryptographiques sans service externe.
- `GET /api/v1/auth/identity` exige un bearer token valide et ne retourne que le subject vérifié, email présent dans le token s'il existe et expiry. Aucun rôle/tenant venant du JWT n'est renvoyé ni autorisé.
- `GET /api/v1/auth/session` a été ajouté : le subject validé est résolu en memberships actifs et permissions courantes par le repository PostgreSQL (tables legacy référencées par le code Go). Les memberships doivent être ACTIFS; les stations sont filtrées dans le tenant et actives; les permissions sans grant sont refusées. L'absence de membership renvoie 403 et une erreur de schéma/DB 503.
- Cette lecture repose sur des tables (`erp_memberships`, `tenant_members`, RBAC legacy) dont le DDL n'est pas présent dans les migrations suivies. Le comportement réel doit être testé sur un snapshot de préproduction. Aucun fallback d'email/claim n'est autorisé.
- La route ne vérifie pas encore l'état de compte auprès du fournisseur Neon Auth et ne constitue pas la migration des flows de connexion/session côté frontend. Aucun endpoint métier Node n'est encore branché à ces memberships.
- L'ancien frontend et le login Go ne sont pas encore basculés. Ne pas présenter cette tranche comme une intégration complète Neon Auth.

## À faire avant usage métier / production

1. Obtenir/configurer le vrai issuer, audience et JWKS depuis le projet Neon Auth (variables secrètes/config de déploiement, jamais supposer le endpoint).
2. Réconcilier le schéma live et créer une stratégie additive d'identité/membership liant le subject Neon à l'appartenance existante, sans lier automatiquement sur email.
3. Vérifier compte actif, tenants, stations et permissions courantes depuis PostgreSQL; session métier ambiguë/refusée par défaut.
4. Intégrer les flows/login/logout/restauration via SDK/API Neon Auth officiellement configurés; remplacer les contrats démo frontend seulement après tests E2E.
5. Tester rotation JWKS, issuer/audience incorrects, expiration, révocation et comptes sans appartenance.

## Tests présents

JWT RS256 valide; signature étrangère; token malformed/expiré; mauvais issuer/audience; route protégée sans bearer; sonde health/readiness.
