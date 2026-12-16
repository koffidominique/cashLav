package auth

import (
	"context"
	"database/sql"
	"database/sql/driver"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

type readinessTestDriver struct {
	schemaReady   bool
	starterExists bool
}

func (d readinessTestDriver) Open(string) (driver.Conn, error) {
	return readinessTestConn{schemaReady: d.schemaReady, starterExists: d.starterExists}, nil
}

type readinessTestConn struct {
	schemaReady   bool
	starterExists bool
}

func (readinessTestConn) Prepare(string) (driver.Stmt, error) { return nil, errors.New("Prepare not supported") }
func (readinessTestConn) Close() error                       { return nil }
func (readinessTestConn) Begin() (driver.Tx, error)           { return nil, errors.New("transactions not supported") }
func (c readinessTestConn) QueryContext(_ context.Context, query string, _ []driver.NamedValue) (driver.Rows, error) {
	if strings.Contains(query, "to_regclass('public.tenants')") {
		return &readinessTestRows{value: c.schemaReady}, nil
	}
	if strings.Contains(query, "subscription_plans WHERE code='STARTER'") {
		return &readinessTestRows{value: c.starterExists}, nil
	}
	return nil, errors.New("unexpected query")
}

type readinessTestRows struct {
	value driver.Value
	sent  bool
}

func (r *readinessTestRows) Columns() []string { return []string{"ready"} }
func (r *readinessTestRows) Close() error     { return nil }
func (r *readinessTestRows) Next(dest []driver.Value) error {
	if r.sent {
		return io.EOF
	}
	dest[0] = r.value
	r.sent = true
	return nil
}

func readinessTestDB(t *testing.T) *sql.DB {
	return readinessTestDBWithReadiness(t, true, true)
}

func readinessTestDBWithReadiness(t *testing.T, schemaReady, starterExists bool) *sql.DB {
	t.Helper()
	db := sql.OpenDB(readinessTestConnector{schemaReady: schemaReady, starterExists: starterExists})
	t.Cleanup(func() { _ = db.Close() })
	return db
}

type readinessTestConnector struct {
	schemaReady   bool
	starterExists bool
}

func (c readinessTestConnector) Connect(context.Context) (driver.Conn, error) {
	return readinessTestConn{schemaReady: c.schemaReady, starterExists: c.starterExists}, nil
}
func (c readinessTestConnector) Driver() driver.Driver {
	return readinessTestDriver{schemaReady: c.schemaReady, starterExists: c.starterExists}
}

func TestNewAuthHandlerDefaultsToSupabaseAndFailsClosedWithoutConfiguration(t *testing.T) {
	handler := NewAuthHandler(NewVerifier("", "", nil), "", "")
	response := httptest.NewRecorder()
	handler.Config(response, httptest.NewRequest(http.MethodGet, "/api/v1/auth/config", nil))
	var config ConfigResponse
	if err := json.Unmarshal(response.Body.Bytes(), &config); err != nil {
		t.Fatal(err)
	}
	if config.Mode != "supabase" || config.Configured {
		t.Fatalf("unexpected Auth config: %+v", config)
	}
}

func TestAuthConfigReportsSignupReadinessFromSupabaseAuthConfig(t *testing.T) {
	tests := []struct {
		name       string
		url        string
		anonKey    string
		redirect   string
		wantReady  bool
	}{
		{name: "complete auth config", url: "https://supabase.example.test", anonKey: "public-test-key", redirect: "https://app.example.test/auth/callback", wantReady: true},
		{name: "missing supabase url", url: "", anonKey: "public-test-key", redirect: "https://app.example.test/auth/callback", wantReady: false},
		{name: "missing anon key", url: "https://supabase.example.test", anonKey: "", redirect: "https://app.example.test/auth/callback", wantReady: false},
		{name: "missing redirect url", url: "https://supabase.example.test", anonKey: "public-test-key", redirect: "", wantReady: false},
		{name: "invalid redirect url", url: "https://supabase.example.test", anonKey: "public-test-key", redirect: "not-a-url", wantReady: false},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			handler := NewAuthHandlerWithConfig(
				NewVerifier("", "", nil),
				test.url,
				test.anonKey,
				readinessTestDB(t),
				"supabase",
				test.redirect,
			)
			response := httptest.NewRecorder()
			handler.Config(response, httptest.NewRequest(http.MethodGet, "/api/v1/auth/config", nil))
			var config ConfigResponse
			if err := json.Unmarshal(response.Body.Bytes(), &config); err != nil {
				t.Fatal(err)
			}
			if config.SignupReady != test.wantReady {
				t.Fatalf("signupReady = %v, want %v", config.SignupReady, test.wantReady)
			}
		})
	}
}

func TestSignUpUsesServerCallbackAndDoesNotExposeExistingAccounts(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/auth/v1/signup" {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		if r.URL.Query().Get("redirect_to") != "http://app.example.test/auth/callback" {
			t.Errorf("unexpected redirect: %s", r.URL.Query().Get("redirect_to"))
		}
		if r.Header.Get("apikey") != "public-test-key" {
			t.Errorf("missing anon key header")
		}
		var payload struct {
			Email    string            `json:"email"`
			Password string            `json:"password"`
			Data     map[string]string `json:"data"`
		}
		if err := json.NewDecoder(r.Body).Decode(&payload); err != nil {
			t.Errorf("decode signup payload: %v", err)
		}
		if payload.Email != "owner@example.ci" || payload.Password != "long-secure-passphrase" || payload.Data["full_name"] != "Awa Koné" {
			t.Errorf("unexpected signup payload: %+v", payload)
		}
		w.Header().Set("Content-Type", "application/json")
		_, _ = io.WriteString(w, `{"user":{"id":"existing-user","identities":[]}}`)
	}))
	defer server.Close()

	handler := NewAuthHandlerWithConfig(NewVerifier("", "", nil), server.URL, "public-test-key", readinessTestDB(t), "supabase", "http://app.example.test/auth/callback")
	request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/signup", strings.NewReader(`{"email":"Owner@Example.ci","password":"long-secure-passphrase","fullName":"Awa Koné"}`))
	response := httptest.NewRecorder()
	handler.SignUp(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("signup status = %d, body = %s", response.Code, response.Body.String())
	}
	if strings.Contains(response.Body.String(), "existing-user") || strings.Contains(response.Body.String(), "owner@example.ci") {
		t.Fatalf("signup response leaked account information: %s", response.Body.String())
	}
	var result signupResponse
	if err := json.Unmarshal(response.Body.Bytes(), &result); err != nil {
		t.Fatal(err)
	}
	if !result.PendingEmailConfirmation || result.Message == "" {
		t.Fatalf("expected generic confirmation response, got %+v", result)
	}
}

func TestRecoverPasswordUsesGenericResponseForUnknownAddress(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/auth/v1/recover" {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		if r.URL.Query().Get("redirect_to") != "http://app.example.test/" {
			t.Errorf("unexpected redirect: %s", r.URL.Query().Get("redirect_to"))
		}
		w.WriteHeader(http.StatusNotFound)
		_, _ = io.WriteString(w, `{"message":"User not found"}`)
	}))
	defer server.Close()

	handler := NewAuthHandlerWithConfig(NewVerifier("", "", nil), server.URL, "public-test-key", nil, "supabase", "http://app.example.test/")
	request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/recover", strings.NewReader(`{"email":"missing@example.ci"}`))
	response := httptest.NewRecorder()
	handler.RecoverPassword(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("recovery status = %d, body = %s", response.Code, response.Body.String())
	}
	if strings.Contains(response.Body.String(), "missing@example.ci") || strings.Contains(response.Body.String(), "User not found") {
		t.Fatalf("recovery response leaked account status: %s", response.Body.String())
	}
}

func TestLogoutForwardsTheSupabaseAccessToken(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if got := r.Header.Get("Authorization"); got != "Bearer user-access-token" {
			t.Errorf("logout authorization = %q", got)
		}
		if got := r.Header.Get("apikey"); got != "public-test-key" {
			t.Errorf("logout apikey = %q", got)
		}
		w.WriteHeader(http.StatusNoContent)
	}))
	defer server.Close()

	handler := NewAuthHandlerWithConfig(NewVerifier("", "", nil), server.URL, "public-test-key", nil, "supabase", "")
	request := httptest.NewRequest(http.MethodPost, "/api/v1/auth/logout", nil)
	request.Header.Set("Authorization", "Bearer user-access-token")
	response := httptest.NewRecorder()
	handler.Logout(response, request)
	if response.Code != http.StatusOK {
		t.Fatalf("logout status = %d", response.Code)
	}
}

func TestSafeStationCodeHandlesShortAndNonAsciiNames(t *testing.T) {
	for _, name := range []string{"X", "洗車場", "    ", "Abidjan Cocody Station"} {
		if code := safeStationCode(name); code == "" || len(code) > 8 {
			t.Errorf("invalid station code for %q: %q", name, code)
		}
	}
}

func TestCleanOptionalPhoneAcceptsFormattedNumbersAndRejectsInvalidValues(t *testing.T) {
	for _, value := range []string{"", "+225 07 00 00 00 00", "01-23-45-67-89", "(225) 0102030405"} {
		if cleaned, ok := cleanOptionalPhone(value); !ok || cleaned != value {
			t.Errorf("cleanOptionalPhone(%q) = (%q, %v), want unchanged valid value", value, cleaned, ok)
		}
	}
	for _, value := range []string{"12", "phone number", "+225-ABCDE", strings.Repeat("1", 33)} {
		if cleaned, ok := cleanOptionalPhone(value); ok {
			t.Errorf("cleanOptionalPhone(%q) = (%q, true), want invalid", value, cleaned)
		}
	}
}
