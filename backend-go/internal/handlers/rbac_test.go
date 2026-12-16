package handlers

import (
	"testing"

	"github.com/ivoirewash/erp-backend/internal/auth"
)

// TestCanonicalRoleUnification verifies that historical and canonical roles
// are one and the same set: OWNER ≡ TENANT_ADMIN, MANAGER ≡ STATION_MANAGER.
func TestCanonicalRoleUnification(t *testing.T) {
	cases := map[string]string{
		"OWNER":           "OWNER",
		"TENANT_ADMIN":    "OWNER",
		"MANAGER":         "MANAGER",
		"STATION_MANAGER": "MANAGER",
		"CASHIER":         "CASHIER",
		" owner ":         "OWNER",
	}
	for input, want := range cases {
		if got, ok := canonicalRole(input); !ok || got != want {
			t.Errorf("canonicalRole(%q) = %q,%v ; attendu %q", input, got, ok, want)
		}
	}
	if _, ok := canonicalRole("INCONNU"); ok {
		t.Error("rôle inconnu accepté")
	}
	// tenant_members.role vs erp_memberships.role pointent sur le même canon.
	if memberIdentityRole("TENANT_ADMIN", "OWNER") != "OWNER" || memberIdentityRole("MANAGER", "STATION_MANAGER") != "MANAGER" {
		t.Error("unification tenant_members/erp_memberships incorrecte")
	}
}

// TestRoleDefaultPermissions verifies the fallback decision matrix used when
// no RBAC rows are configured for the tenant.
func TestRoleDefaultPermissions(t *testing.T) {
	owner := roleDefaultPermissions["OWNER"]
	for _, p := range []string{PermCashRefund, PermMembersManage, PermSettingsManage, PermCatalogManage, PermCashClose} {
		if !owner[p] {
			t.Errorf("OWNER devrait avoir %s", p)
		}
	}
	manager := roleDefaultPermissions["MANAGER"]
	if manager[PermCashRefund] || manager[PermMembersManage] {
		t.Error("MANAGER ne doit pas rembourser ni gérer les membres")
	}
	if !manager[PermOrderCreate] || !manager[PermInventoryManage] {
		t.Error("MANAGER doit pouvoir créer des commandes et gérer le stock")
	}
	cashier := roleDefaultPermissions["CASHIER"]
	if !cashier[PermCashPayment] || cashier[PermCashRefund] || cashier[PermCashOpen] || cashier[PermSettingsManage] {
		t.Error("matrice CASHIER incorrecte")
	}
}

// TestIdentityRolesAccepted verifies Verify() accepts both historical and
// canonical role spellings in the JWT claims.
func TestIdentityRolesAccepted(t *testing.T) {
	for _, role := range []string{"OWNER", "MANAGER", "CASHIER", "TENANT_ADMIN", "STATION_MANAGER", "SUPERADMIN"} {
		if _, ok := canonicalRole(role); !ok && role != "SUPERADMIN" {
			t.Errorf("rôle JWT %q refusé par l'unification", role)
		}
	}
	id := auth.Identity{Role: "TENANT_ADMIN", TenantID: "t"}
	if !id.Manager() {
		t.Error("TENANT_ADMIN doit être reconnu comme manager")
	}
}

// TestRequirePermissionFailClosed verifies a CASHIER without permissions gets 403.
func TestRequirePermissionFailClosed(t *testing.T) {
	// Sans DB (nil), memberAllowedByRBAC renverra une erreur -> socle par défaut.
	h := &FeatureHandler{db: nil}
	id := auth.Identity{Role: "CASHIER", TenantID: "00000000-0000-0000-0000-000000000001", Subject: "00000000-0000-0000-0000-0000000000aa"}
	if h.memberHasPermission(nil, id, id.Subject, PermCashRefund) {
		t.Error("CASHIER ne doit jamais rembourser, même sans RBAC configuré")
	}
	if !h.memberHasPermission(nil, id, id.Subject, PermCashPayment) {
		t.Error("CASHIER doit pouvoir encaisser (socle)")
	}
	super := auth.Identity{Role: "SUPERADMIN", TenantID: "x"}
	if !h.memberHasPermission(nil, super, super.Subject, PermMembersManage) {
		t.Error("SUPERADMIN doit passer")
	}
}
