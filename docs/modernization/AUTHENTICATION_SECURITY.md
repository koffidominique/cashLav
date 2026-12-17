# Authentification — implémentation progressive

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
