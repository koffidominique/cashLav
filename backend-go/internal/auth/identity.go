package auth

import (
	"context"
	"errors"
)

type Identity struct {
	Role      string
	TenantID  string
	StationID string
	Subject   string
	Email     string
	Stations  []string
}

type ScopeKey struct{}

func FromContext(ctx context.Context) (Identity, bool) {
	id, ok := ctx.Value(ScopeKey{}).(Identity)
	return id, ok
}

func SetContext(ctx context.Context, id Identity) context.Context {
	return context.WithValue(ctx, ScopeKey{}, id)
}

func (id Identity) Scope(tenant, station string) (string, string, error) {
	if id.Role != "SUPERADMIN" && id.TenantID != "" && tenant != "" && tenant != id.TenantID {
		return "", "", errors.New("entreprise non autorisée")
	}
	if tenant == "" {
		tenant = id.TenantID
	}
	if tenant == "" {
		return "", "", errors.New("entreprise non attribuée")
	}
	if station == "" {
		station = id.StationID
	}
	if id.StationID != "" && station != id.StationID && len(id.Stations) == 0 {
		return "", "", errors.New("station non autorisée")
	}
	if len(id.Stations) > 0 {
		found := false
		for _, s := range id.Stations {
			if s == station {
				found = true
			}
		}
		if !found {
			return "", "", errors.New("station non autorisée")
		}
	}
	if station == "" {
		return "", "", errors.New("station requise")
	}
	return tenant, station, nil
}
