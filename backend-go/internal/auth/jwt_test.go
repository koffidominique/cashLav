package auth

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"fmt"
	"testing"
	"time"
)

func signed(t *testing.T, claims map[string]any, key string) string {
	t.Helper()
	header := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))
	payload, err := json.Marshal(claims)
	if err != nil {
		t.Fatal(err)
	}
	data := header + "." + base64.RawURLEncoding.EncodeToString(payload)
	h := hmac.New(sha256.New, []byte(key))
	_, _ = h.Write([]byte(data))
	return data + "." + base64.RawURLEncoding.EncodeToString(h.Sum(nil))
}
func base() map[string]any {
	return map[string]any{"sub": "user-test", "email": "test@example.ci", "role": "authenticated", "aud": "authenticated", "exp": time.Now().Add(time.Hour).Unix(), "app_metadata": map[string]any{"erp_role": "STATION_MANAGER", "tenant_id": "tenant-test", "station_id": "station-test"}}
}
func TestJWTSignatureExpiryScope(t *testing.T) {
	v := NewVerifier("", "test-only-secret", nil)
	c := base()
	token := signed(t, c, "test-only-secret")
	id, err := v.Verify(token)
	if err != nil {
		t.Fatal(err)
	}
	if id.Role != "STATION_MANAGER" || id.StationID != "station-test" {
		t.Fatalf("unexpected identity: %+v", id)
	}
	if _, _, err = id.Scope("other", "station-test"); err == nil {
		t.Fatal("cross-tenant accepted")
	}
	if _, _, err = id.Scope("tenant-test", "other"); err == nil {
		t.Fatal("cross-station accepted")
	}
	if _, err = v.Verify(signed(t, c, "wrong")); err == nil {
		t.Fatal("invalid signature accepted")
	}
	c["exp"] = time.Now().Add(-time.Hour).Unix()
	if _, err = v.Verify(signed(t, c, "test-only-secret")); err == nil {
		t.Fatal("expired token accepted")
	}
}
func TestJWTMultiStationAndRole(t *testing.T) {
	v := NewVerifier("", "test-only-secret", nil)
	c := base()
	c["app_metadata"] = map[string]any{"erp_role": "TENANT_ADMIN", "tenant_id": "tenant-test", "station_ids": []string{"station-one", "station-two"}}
	id, err := v.Verify(signed(t, c, "test-only-secret"))
	if err != nil {
		t.Fatal(err)
	}
	if id.StationID != "station-one" {
		t.Fatal(fmt.Sprintf("wrong default station %s", id.StationID))
	}
	if _, station, err := id.Scope("", "station-two"); err != nil || station != "station-two" {
		t.Fatalf("station %s: %v", station, err)
	}
	c["app_metadata"] = map[string]any{"erp_role": "INVALID", "tenant_id": "tenant-test"}
	if _, err = v.Verify(signed(t, c, "test-only-secret")); err == nil {
		t.Fatal("unknown role accepted")
	}
}
