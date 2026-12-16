package repository

import (
	"context"
	"testing"

	"github.com/ivoirewash/erp-backend/internal/auth"
)

// TestScopedNoStationClaim verifies that an identity without a station claim
// is rejected for station-scoped repository access, and that identities
// limited to a set of stations cannot reach a station outside that list.
func TestScopedRequiresStation(t *testing.T) {
	ctx := context.WithValue(context.Background(), auth.IdentityKey, auth.Identity{Role: "CASHIER", TenantID: "00000000-0000-0000-0000-000000000001"})
	if _, _, err := scoped(ctx); err == nil {
		t.Fatal("une station est requise : accès sans claim de station accepté")
	}
}

func TestScopedStationMembership(t *testing.T) {
	member := auth.Identity{Role: "STATION_MANAGER", TenantID: "00000000-0000-0000-0000-000000000001", Stations: []string{"00000000-0000-0000-0000-0000000000aa"}}
	ctx := context.WithValue(context.Background(), auth.IdentityKey, member)
	if _, _, err := scoped(ctx); err == nil {
		t.Fatal("une station explicite est attendue pour les rôles multi-stations")
	}
	ctx = context.WithValue(context.Background(), auth.IdentityKey, auth.Identity{Role: "STATION_MANAGER", TenantID: "00000000-0000-0000-0000-000000000001", StationID: "00000000-0000-0000-0000-0000000000bb", Stations: []string{"00000000-0000-0000-0000-0000000000aa"}})
	if _, _, err := scoped(ctx); err == nil {
		t.Fatal("station hors liste membership acceptée")
	}
	ctx = context.WithValue(context.Background(), auth.IdentityKey, auth.Identity{Role: "STATION_MANAGER", TenantID: "00000000-0000-0000-0000-000000000001", StationID: "00000000-0000-0000-0000-0000000000aa"})
	if _, station, err := scoped(ctx); err != nil || station != "00000000-0000-0000-0000-0000000000aa" {
		t.Fatalf("station de la liste refusée: %v", err)
	}
}
