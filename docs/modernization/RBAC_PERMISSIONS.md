# RBAC métier — politique et première intégration

## Rôles conservés et normalisés

`TENANT_ADMIN → OWNER`, `STATION_MANAGER → MANAGER`; `OWNER`, `MANAGER`, `CASHIER`, `SUPERADMIN` restent distincts. Les rôles inconnus sont refusés. Le rôle du JWT n'est jamais utilisé.

## Code ajouté

- `src/modules/authorization/rbac.ts`: catalogue de permissions et politique pure avec tests.
- `src/modules/auth/membership-repository.ts`: pour le subject Neon vérifié, lit les memberships legacy `erp_memberships` jointes à `tenant_members` actifs et aux tenants actifs; stations vérifiées contre la table `stations` active et du bon tenant; droits chargés des tables `roles`, `role_permissions`, `permissions`, `user_permission_overrides`. Le rôle vient de la base; unknown/absence de grants est deny-by-default. Les rôles historiques sont normalisés.
- `GET /api/v1/auth/session`: exige token vérifié et renvoie les memberships actifs et permissions actuelles; 403 en absence de membership; 503 lorsque l'autorité PostgreSQL est indisponible ou que son schéma ne correspond pas. Aucun fallback de rôle/JWT/email.

La politique refuse tenant/station non concordants, permissions absentes et comptes inactifs. `mayManagePermissions` interdit auto-élévation, modification de OWNER/SUPERADMIN, périmètre étranger, édition par MANAGER et attribution de privilège global.

## Portée et blocages

Cette session ne crée pas d'opérations ERP et les routes Go restent actives. Les noms/colonnes des tables interrogées sont attestés par les requêtes Go existantes mais leur DDL n'est pas versionné dans le dépôt; elles peuvent ne pas exister dans une base bâtie uniquement avec le SQL `001_init_schema.sql`. Le comportement est alors un refus 503, sans contournement. Une vérification contre le schéma Neon réel ou un snapshot autorisé reste nécessaire. `SUPERADMIN` global n'est pas établi par une membership tenant : aucun superadmin n'est inventé; son modèle global est à intégrer séparément depuis une source d'autorité documentée.

Les routes métier Node ne sont pas encore branchées aux guards RBAC, et aucun changement de permissions n'est exposé. Chaque route métier devra charger/valider membership et permissions actuelles avant l'opération, dans le même contexte transactionnel quand pertinent.
