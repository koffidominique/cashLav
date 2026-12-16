package main

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"github.com/ivoirewash/erp-backend/internal/auth"
)

func TestHealthReadinessAndProtectedRoutes(t *testing.T) {
	router := buildRouter(nil, auth.NewVerifier("", "", nil))
	health := httptest.NewRecorder()
	router.ServeHTTP(health, httptest.NewRequest(http.MethodGet, "/health", nil))
	if health.Code != 200 {
		t.Fatalf("health: %d", health.Code)
	}
	ready := httptest.NewRecorder()
	router.ServeHTTP(ready, httptest.NewRequest(http.MethodGet, "/ready", nil))
	if ready.Code != 503 {
		t.Fatalf("ready without dependencies: %d", ready.Code)
	}
	protected := httptest.NewRecorder()
	router.ServeHTTP(protected, httptest.NewRequest(http.MethodGet, "/api/v1/app/planning/shifts", nil))
	if protected.Code != 401 {
		t.Fatalf("unauthenticated planning: %d", protected.Code)
	}
	var data map[string]any
	if err := json.Unmarshal(ready.Body.Bytes(), &data); err != nil || data["ready"] != false {
		t.Fatalf("invalid readiness payload: %s %v", ready.Body.String(), err)
	}
}
