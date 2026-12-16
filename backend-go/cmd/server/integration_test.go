package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"github.com/ivoirewash/erp-backend/internal/auth"
)

// Integration tests over the full router (buildRouter with db=nil):
// they exercise the real middleware chain (CORS, JWT verify, role gates)
// without a database, asserting the fail-closed contract of each surface.

const testSecret = "integration-test-secret-not-for-production"

func signToken(t *testing.T, meta map[string]any) string {
	t.Helper()
	head := base64.RawURLEncoding.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`))
	payloadBytes, _ := json.Marshal(map[string]any{
		"sub":          "user-int",
		"email":        "owner@example.ci",
		"role":         "authenticated",
		"aud":          "authenticated",
		"exp":          time.Now().Add(5 * time.Minute).Unix(),
		"iss":          "https://supabase.example/auth/v1",
		"app_metadata": meta,
	})
	payload := base64.RawURLEncoding.EncodeToString(payloadBytes)
	mac := hmac.New(sha256.New, []byte(testSecret))
	mac.Write([]byte(head + "." + payload))
	return head + "." + payload + "." + base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func get(t *testing.T, router http.Handler, path, bearer string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(http.MethodGet, path, nil)
	if bearer != "" {
		req.Header.Set("Authorization", "Bearer "+bearer)
	}
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	return rec
}

func TestIntegrationReadyFailsClosedWithoutDependencies(t *testing.T) {
	router := buildRouter(nil, auth.NewVerifier("https://supabase.example", testSecret, nil))
	rec := get(t, router, "/ready", "")
	if rec.Code != http.StatusServiceUnavailable {
		t.Fatalf("/ready sans DB: %d, attendu 503", rec.Code)
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil || body["ready"] != false {
		t.Fatalf("payload /ready invalide: %s", rec.Body.String())
	}
}

func TestIntegrationAppSurfaceRequiresJWTAndClientRole(t *testing.T) {
	router := buildRouter(nil, auth.NewVerifier("", testSecret, nil))

	// Sans JWT → 401 sur toutes les routes /app
	if rec := get(t, router, "/api/v1/app/customers", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("customers sans JWT: %d, attendu 401", rec.Code)
	}

	// JWT valide role SUPERADMIN → interdit sur l'espace client
	super := signToken(t, map[string]any{"erp_role": "SUPERADMIN", "tenant_id": "tenant-a"})
	if rec := get(t, router, "/api/v1/app/customers", super); rec.Code != http.StatusForbidden {
		t.Fatalf("customers SUPERADMIN: %d, attendu 403", rec.Code)
	}

	// JWT client sans tenant → 401 fail closed (le vérifieur rejette un rôle
	// client sans entreprise attribuée, avant tout accès handler)
	noTenant := signToken(t, map[string]any{"erp_role": "OWNER"})
	if rec := get(t, router, "/api/v1/app/customers", noTenant); rec.Code != http.StatusUnauthorized {
		t.Fatalf("customers sans tenant: %d, attendu 401", rec.Code)
	}

	// JWT avec tenant/station hors UUID : la DB nil court-circuite (503)
	// mais la requête a passé auth et rôle — jamais 401/403
	badUUID := signToken(t, map[string]any{"erp_role": "OWNER", "tenant_id": "tenant-a", "station_id": "st-a"})
	if rec := get(t, router, "/api/v1/app/customers", badUUID); rec.Code == http.StatusUnauthorized || rec.Code == http.StatusForbidden {
		t.Fatalf("customers tenant non-UUID rejeté en amont: %d", rec.Code)
	}

	// JWT invalide (mauvaise signature) → 401
	bad := strings.Replace(signToken(t, map[string]any{"erp_role": "OWNER", "tenant_id": "tenant-a"}), ".", ".x", 1)
	if rec := get(t, router, "/api/v1/app/customers", bad); rec.Code != http.StatusUnauthorized {
		t.Fatalf("customers JWT falsifié: %d, attendu 401", rec.Code)
	}

	// JWT client complet : la requête atteint le handler (503/500 car db=nil,
	// mais jamais 401/403 : l'autorisation a réussi)
	ok := signToken(t, map[string]any{"erp_role": "TENANT_ADMIN", "tenant_id": "tenant-a", "station_id": "st-a"})
	rec := get(t, router, "/api/v1/app/customers", ok)
	if rec.Code == http.StatusUnauthorized || rec.Code == http.StatusForbidden {
		t.Fatalf("customers avec JWT valide rejeté: %d", rec.Code)
	}
}

func TestIntegrationAdminSurfaceReservedToSuperAdmin(t *testing.T) {
	router := buildRouter(nil, auth.NewVerifier("", testSecret, nil))

	if rec := get(t, router, "/api/v1/admin/tenants", ""); rec.Code != http.StatusUnauthorized {
		t.Fatalf("admin sans JWT: %d, attendu 401", rec.Code)
	}

	client := signToken(t, map[string]any{"erp_role": "OWNER", "tenant_id": "tenant-a"})
	if rec := get(t, router, "/api/v1/admin/tenants", client); rec.Code != http.StatusForbidden {
		t.Fatalf("admin avec OWNER: %d, attendu 403", rec.Code)
	}
}

func TestIntegrationCORSNeverWildcard(t *testing.T) {
	t.Setenv("CORS_ORIGINS", "")
	router := buildRouter(nil, auth.NewVerifier("", testSecret, nil))
	req := httptest.NewRequest(http.MethodOptions, "/api/v1/app/customers", nil)
	req.Header.Set("Origin", "https://evil.example")
	req.Header.Set("Access-Control-Request-Method", "GET")
	rec := httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if allow := rec.Header().Get("Access-Control-Allow-Origin"); allow == "*" || allow == "https://evil.example" {
		t.Fatalf("CORS trop permissif: %q", allow)
	}

	t.Setenv("CORS_ORIGINS", "https://app.ivoirewash.ci")
	router = buildRouter(nil, auth.NewVerifier("", testSecret, nil))
	req = httptest.NewRequest(http.MethodOptions, "/api/v1/app/customers", nil)
	req.Header.Set("Origin", "https://app.ivoirewash.ci")
	req.Header.Set("Access-Control-Request-Method", "GET")
	rec = httptest.NewRecorder()
	router.ServeHTTP(rec, req)
	if allow := rec.Header().Get("Access-Control-Allow-Origin"); allow != "https://app.ivoirewash.ci" {
		t.Fatalf("origines autorisées non honorée: %q", allow)
	}
}

func TestIntegrationHealthContract(t *testing.T) {
	router := buildRouter(nil, auth.NewVerifier("", testSecret, nil))
	rec := get(t, router, "/health", "")
	if rec.Code != http.StatusOK {
		t.Fatalf("health: %d", rec.Code)
	}
	var body map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &body); err != nil {
		t.Fatalf("health payload: %v", err)
	}
	if body["payment"] != "CASH_ONLY" || body["currency"] != "FCFA" {
		t.Fatalf("contrat espèces/FCFA non exposé: %v", body)
	}
	if !strings.Contains(rec.Header().Get("Content-Type"), "application/json") {
		t.Fatalf("content-type health: %q", rec.Header().Get("Content-Type"))
	}
}
