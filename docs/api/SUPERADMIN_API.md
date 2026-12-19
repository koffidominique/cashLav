# API SuperAdmin — Gestion des plans, overrides et entitlements

La documentation détaillée de l'API SuperAdmin se trouve ici :

`docs/superadmin/API_SUPERADMIN.md`

---

## Résumé des endpoints

Base URL : `http://<host>:<port>/api/v1/superadmin`

Tous les endpoints nécessitent :
- une authentification Bearer JWT (`Authorization: Bearer <token>`)
- le rôle **SUPERADMIN** actif

| Méthode | Endpoint | Description |
|---------|----------|-------------|
| `GET` | `/plans` | Lister tous les plans avec entitlements |
| `GET` | `/plans/:code` | Détail d'un plan |
| `PUT` | `/plans/:code` | Mettre à jour les entitlements d'un plan |
| `POST` | `/tenants/:id/override` | Appliquer un override à un tenant |
| `DELETE` | `/tenants/:id/override` | Supprimer un override de tenant |
| `GET` | `/tenants/:id/entitlements` | Voir les entitlements effectives d'un tenant |

---

## Codes d'erreur communs

| Code | HTTP | Signification |
|------|------|---------------|
| `SUPERADMIN_REQUIRED` | 403 | L'utilisateur n'a pas le rôle SUPERADMIN actif |
| `PLAN_NOT_FOUND` | 404 | Le plan demandé n'existe pas |
| `TENANT_NOT_FOUND` | 404 | Le tenant demandé n'existe pas |
| `INVALID_PLAN_CODE` | 400 | Code de plan invalide |
| `INVALID_TENANT_ID` | 400 | ID de tenant invalide |
| `UPDATE_FAILED` | 400 | Échec de la mise à jour des entitlements |
| `OVERRIDE_FAILED` | 400 | Échec de l'application de l'override |
| `DATABASE_UNAVAILABLE` | 503 | Base de données indisponible |
