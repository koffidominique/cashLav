package handlers

import (
	"context"
	"database/sql"
	"errors"
	"net/http"
	"strings"

	"github.com/ivoirewash/erp-backend/internal/auth"
)

// Unification des rôles : tenant_members expose OWNER/MANAGER/CASHIER
// (modèle UI) tandis que erp_memberships / claims JWT utilisent
// TENANT_ADMIN/STATION_MANAGER/CASHIER. Ce fichier définit la table
// d'équivalence unique et la vérification de permissions par leRBAC
// (roles/permissions/role_permissions/user_permission_overrides), en
// complément — jamais à la place — des filtres tenant/station explicites.
var roleAliases = map[string]string{
	"OWNER":           "OWNER",
	"TENANT_ADMIN":    "OWNER",
	"MANAGER":         "MANAGER",
	"STATION_MANAGER": "MANAGER",
	"CASHIER":         "CASHIER",
}

// canonicalRole maps any accepted role spelling (nouveau ou historique)
// onto the canonical tenant_members role.
func canonicalRole(role string) (string, bool) {
	r := strings.ToUpper(strings.TrimSpace(role))
	c, ok := roleAliases[r]
	return c, ok
}

// memberIdentityRole renvoie le rôle canonique du membre ciblé.
func memberIdentityRole(tenantMembersRole, erpRole string) string {
	if c, ok := canonicalRole(tenantMembersRole); ok {
		return c
	}
	if c, ok := canonicalRole(erpRole); ok {
		return c
	}
	return strings.ToUpper(strings.TrimSpace(erpRole))
}

// Permission slugs conventionnés. Ils correspondent aux lignes de la table
// `permissions` (migration 006) ; un slug inconnu est refusé par défaut.
const (
	PermCashOpen        = "cash.open"
	PermCashPayment     = "cash.payment"
	PermCashRefund      = "cash.refund"
	PermCashExpense     = "cash.expense"
	PermCashClose       = "cash.close"
	PermOrderCreate     = "order.create"
	PermOrderStatus     = "order.status"
	PermWasherManage    = "washer.manage"
	PermInventoryManage = "inventory.manage"
	PermSettingsManage  = "settings.manage"
	PermPlanningManage  = "planning.manage"
	PermMembersManage   = "members.manage"
	PermSMSManage       = "sms.manage"
	PermCatalogManage   = "catalog.manage"
)

// roleDefaultPermissions : socle minimal appliqué quand aucune ligne RBAC
// n'existe encore pour le rôle du tenant (rôles système non configurés).
var roleDefaultPermissions = map[string]map[string]bool{
	"OWNER": func() map[string]bool {
		all := map[string]bool{}
		for _, p := range []string{PermCashOpen, PermCashPayment, PermCashRefund, PermCashExpense, PermCashClose, PermOrderCreate, PermOrderStatus, PermWasherManage, PermInventoryManage, PermSettingsManage, PermPlanningManage, PermMembersManage, PermSMSManage, PermCatalogManage} {
			all[p] = true
		}
		return all
	}(),
	"MANAGER": {PermCashOpen: true, PermCashPayment: true, PermCashExpense: true, PermOrderCreate: true, PermOrderStatus: true, PermWasherManage: true, PermInventoryManage: true, PermPlanningManage: true, PermCatalogManage: true},
	"CASHIER": {PermCashPayment: true, PermOrderCreate: true, PermOrderStatus: true},
}

// memberAllowedByRBAC interroge roles/role_permissions pour le rôle du membre,
// puis applique la surcharge utilisateur (user_permission_overrides).
// allowed == nil signifie « aucune configuration RBAC » → socle par défaut.
func (h *FeatureHandler) memberAllowedByRBAC(ctx context.Context, tenant, userID, permission string) (allowed, configured bool, err error) {
	if h.db == nil {
		return false, false, nil
	}
	// Override utilisateur prioritaire.
	var override sql.NullBool
	err = h.db.QueryRowContext(ctx, `SELECT uo.allowed FROM user_permission_overrides uo JOIN permissions p ON p.id=uo.permission_id WHERE uo.user_id=$1 AND uo.tenant_id=$2 AND p.slug=$3`, userID, tenant, permission).Scan(&override)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return false, false, err
	}
	if errors.Is(err, nil) && override.Valid {
		return override.Bool, true, nil
	}
	var roleAllowed sql.NullBool
	err = h.db.QueryRowContext(ctx, `
		SELECT rp_granted.granted
		FROM erp_memberships em
		JOIN LATERAL (
			SELECT EXISTS(
				SELECT 1
				FROM role_permissions rp
				JOIN roles r ON r.id=rp.role_id
				JOIN permissions p ON p.id=rp.permission_id
				WHERE r.tenant_id=em.tenant_id
				  AND p.slug=$3
				  AND (
					r.slug = LOWER(em.role)
					OR (em.role IN ('TENANT_ADMIN','OWNER') AND r.slug='owner')
					OR (em.role IN ('STATION_MANAGER','MANAGER') AND r.slug='manager')
				  )
			) AS granted
			LIMIT 1
		) rp_granted ON true
		WHERE em.user_id=$1 AND em.tenant_id=$2`, userID, tenant, permission).Scan(&roleAllowed)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return false, false, err
	}
	if err == nil && roleAllowed.Valid {
		return roleAllowed.Bool, true, nil
	}
	return false, false, nil
}

// memberHasPermission décide si l'utilisateur peut exercer la permission dans
// son entreprise : RBAC configuré (roles/permissions/overrides) sinon socle
// par défaut du rôle canonique. SUPERADMIN passe toujours.
func (h *FeatureHandler) memberHasPermission(ctx context.Context, id auth.Identity, userID, permission string) bool {
	if id.Role == "SUPERADMIN" {
		return true
	}
	if userID == "" {
		return false
	}
	allowed, configured, err := h.memberAllowedByRBAC(ctx, id.TenantID, userID, permission)
	if err == nil && configured {
		return allowed
	}
	canonical, ok := canonicalRole(id.Role)
	if !ok {
		return false
	}
	def, ok := roleDefaultPermissions[canonical]
	if !ok {
		return false
	}
	return def[permission]
}

// requirePermission renvoie false après avoir écrit l'erreur 403.
func (h *FeatureHandler) requirePermission(w http.ResponseWriter, id auth.Identity, permission string) bool {
	if h.memberHasPermission(context.Background(), id, id.Subject, permission) {
		return true
	}
	fail(w, 403, errors.New("Permission requise : "+permission))
	return false
}
