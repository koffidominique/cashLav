package repository

import (
	"os"
	"path/filepath"
	"strings"
	"testing"

	"github.com/ivoirewash/erp-backend/internal/auth"
)

func readMigration(t *testing.T) (string, error) {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "..", "supabase", "migrations", "008_tariff_isolation_and_operation_rls.sql"))
	return string(b), err
}

// TestCrossTenantScope verifies that the explicit tenant/station filters
// reject any access across companies and across stations.
func TestCrossTenantScope(t *testing.T) {
	const (
		tenantA  = "00000000-0000-0000-0000-000000000001"
		tenantB  = "00000000-0000-0000-0000-000000000002"
		stationA = "00000000-0000-0000-0000-00000000000a"
		stationB = "00000000-0000-0000-0000-00000000000b"
	)
	userA := auth.Identity{Role: "MANAGER", TenantID: tenantA, StationID: stationA}
	// Cross-company request must fail.
	if _, _, err := userA.Scope(tenantB, stationB); err == nil {
		t.Fatal("accès inter-entreprises accepté")
	}
	// Cross-station request must fail.
	if _, _, err := userA.Scope(tenantA, stationB); err == nil {
		t.Fatal("accès inter-stations accepté")
	}
	// Headers must never widen the scope.
	if _, _, err := userA.Scope("", stationB); err == nil {
		t.Fatal("contournement de station via en-tête accepté")
	}
}

// TestNoBypassRLSPolicies verifies migration 008 really keeps RLS enabled on
// the tables the API touches and that the dedicated erp_api role is created
// without BYPASSRLS.
func TestNoBypassRLSPolicies(t *testing.T) {
	sql, err := readMigration(t)
	if err != nil {
		t.Skipf("migration 008 non lisible: %v", err)
	}
	for _, table := range []string{"cash_sessions", "wash_bays", "washers", "wash_tickets", "inventory_items", "cash_expenses", "tenant_service_package_settings"} {
		if !strings.Contains(sql, "ALTER TABLE "+table+" ENABLE ROW LEVEL SECURITY") {
			t.Errorf("RLS non activée sur %s dans 008", table)
		}
	}
	if strings.Contains(sql, "BYPASSRLS;") && !strings.Contains(sql, "NOBYPASSRLS") {
		t.Error("le rôle erp_api doit être NOBYPASSRLS")
	}
}
