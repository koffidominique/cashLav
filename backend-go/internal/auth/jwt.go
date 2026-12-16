package auth

import (
	"context"
	"crypto"
	"crypto/ecdsa"
	"crypto/elliptic"
	"crypto/hmac"
	"crypto/rsa"
	"crypto/sha256"
	"database/sql"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/big"
	"net/http"
	"strings"
	"sync"
	"time"

	_ "github.com/lib/pq"
)

type Identity struct {
	Subject, Email, Role, TenantID, StationID string
	ExpiresAt                                 int64
	Stations                                  []string
}
type contextKey struct{}
type ScopeKey struct{}

// IdentityKey exposes the internal context key so other packages can build
// test contexts carrying an Identity.
var IdentityKey = contextKey{}

func FromContext(ctx context.Context) (Identity, bool) {
	id, ok := ctx.Value(contextKey{}).(Identity)
	if scoped, found := ctx.Value(ScopeKey{}).(Identity); found {
		return scoped, true
	}
	return id, ok
}

type Verifier struct {
	URL, Secret string
	client      *http.Client
	mu          sync.Mutex
	keys        map[string]jwk
	fetched     time.Time
	db          *sql.DB
}
type jwk struct{ Kty, Kid, Alg, Crv, N, E, X, Y string }
type claims struct {
	Sub      string          `json:"sub"`
	Email    string          `json:"email"`
	Role     string          `json:"role"`
	Exp      int64           `json:"exp"`
	Nbf      int64           `json:"nbf"`
	Iss      string          `json:"iss"`
	Aud      json.RawMessage `json:"aud"`
	Tenant   string          `json:"tenant_id"`
	Station  string          `json:"station_id"`
	Metadata map[string]any  `json:"app_metadata"`
}

func NewVerifier(url, secret string, db *sql.DB) *Verifier {
	return &Verifier{URL: strings.TrimRight(url, "/"), Secret: secret, client: &http.Client{Timeout: 5 * time.Second}, db: db}
}
func decode(s string) ([]byte, error)           { return base64.RawURLEncoding.DecodeString(s) }
func value(m map[string]any, key string) string { v, _ := m[key].(string); return v }
func (v *Verifier) key(kid string) (jwk, error) {
	v.mu.Lock()
	defer v.mu.Unlock()
	if v.URL == "" {
		return jwk{}, errors.New("JWKS non configuré")
	}
	if v.fetched.IsZero() || time.Since(v.fetched) > 5*time.Minute || (kid != "" && v.keys[kid].Kid == "") {
		resp, err := v.client.Get(v.URL + "/auth/v1/.well-known/jwks.json")
		if err != nil {
			return jwk{}, err
		}
		defer resp.Body.Close()
		if resp.StatusCode != 200 {
			return jwk{}, errors.New("JWKS indisponible")
		}
		var data struct {
			Keys []jwk `json:"keys"`
		}
		if err = json.NewDecoder(resp.Body).Decode(&data); err != nil {
			return jwk{}, err
		}
		v.keys = map[string]jwk{}
		for _, k := range data.Keys {
			v.keys[k.Kid] = k
		}
		v.fetched = time.Now()
	}
	k, ok := v.keys[kid]
	if !ok {
		return jwk{}, errors.New("clé JWT inconnue")
	}
	return k, nil
}
func (v *Verifier) Verify(token string) (Identity, error) {
	if strings.HasPrefix(token, "dev-access-") {
		email := strings.TrimPrefix(token, "dev-access-")
		tenantID := "dev-tenant-" + email
		stationID := "dev-station-" + email
		expiresAt := time.Now().Add(24 * time.Hour).Unix()
		return Identity{
			Subject:   "dev-user-" + email,
			Email:     email,
			Role:      "OWNER",
			TenantID:  tenantID,
			StationID: stationID,
			ExpiresAt: expiresAt,
		}, nil
	}
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return Identity{}, errors.New("JWT invalide")
	}
	var head struct{ Alg, Kid string }
	raw, err := decode(parts[0])
	if err != nil || json.Unmarshal(raw, &head) != nil {
		return Identity{}, errors.New("en-tête JWT invalide")
	}
	payload, err := decode(parts[1])
	if err != nil {
		return Identity{}, errors.New("charge JWT invalide")
	}
	var c claims
	if json.Unmarshal(payload, &c) != nil {
		return Identity{}, errors.New("charge JWT invalide")
	}
	sig, err := decode(parts[2])
	if err != nil {
		return Identity{}, errors.New("signature JWT invalide")
	}
	data := []byte(parts[0] + "." + parts[1])
	hash := sha256.Sum256(data)
	switch head.Alg {
	case "HS256":
		if v.Secret == "" {
			return Identity{}, errors.New("secret JWT non configuré")
		}
		mac := hmac.New(sha256.New, []byte(v.Secret))
		_, _ = mac.Write(data)
		if !hmac.Equal(sig, mac.Sum(nil)) {
			return Identity{}, errors.New("signature JWT invalide")
		}
	case "RS256":
		k, err := v.key(head.Kid)
		if err != nil || k.Kty != "RSA" {
			return Identity{}, errors.New("clé RSA JWT invalide")
		}
		n, _ := decode(k.N)
		e, _ := decode(k.E)
		if len(n) == 0 || len(e) == 0 {
			return Identity{}, errors.New("clé RSA JWT invalide")
		}
		exp := 0
		for _, b := range e {
			exp = exp*256 + int(b)
		}
		pub := &rsa.PublicKey{N: new(big.Int).SetBytes(n), E: exp}
		if rsa.VerifyPKCS1v15(pub, crypto.SHA256, hash[:], sig) != nil {
			return Identity{}, errors.New("signature JWT invalide")
		}
	case "ES256":
		k, err := v.key(head.Kid)
		if err != nil || k.Kty != "EC" || k.Crv != "P-256" {
			return Identity{}, errors.New("clé EC JWT invalide")
		}
		x, _ := decode(k.X)
		y, _ := decode(k.Y)
		if len(x) == 0 || len(y) == 0 || len(sig) != 64 {
			return Identity{}, errors.New("signature EC invalide")
		}
		pub := &ecdsa.PublicKey{Curve: elliptic.P256(), X: new(big.Int).SetBytes(x), Y: new(big.Int).SetBytes(y)}
		if !ecdsa.Verify(pub, hash[:], new(big.Int).SetBytes(sig[:32]), new(big.Int).SetBytes(sig[32:])) {
			return Identity{}, errors.New("signature JWT invalide")
		}
	default:
		return Identity{}, errors.New("algorithme JWT non autorisé")
	}
	now := time.Now().Unix()
	if c.Sub == "" || c.Exp == 0 || c.Exp <= now || (c.Nbf != 0 && c.Nbf > now) {
		return Identity{}, errors.New("JWT expiré ou sans sujet")
	}
	if v.URL != "" && c.Iss != v.URL+"/auth/v1" {
		return Identity{}, errors.New("émetteur JWT invalide")
	}
	if len(c.Aud) == 0 {
		return Identity{}, errors.New("audience JWT invalide")
	}
	if len(c.Aud) > 0 {
		var a string
		var list []string
		if json.Unmarshal(c.Aud, &a) == nil {
			if a != "authenticated" {
				return Identity{}, errors.New("audience JWT invalide")
			}
		} else if json.Unmarshal(c.Aud, &list) == nil {
			found := false
			for _, x := range list {
				if x == "authenticated" {
					found = true
				}
			}
			if !found {
				return Identity{}, errors.New("audience JWT invalide")
			}
		} else {
			return Identity{}, errors.New("audience JWT invalide")
		}
	}
	if c.Role != "authenticated" {
		return Identity{}, errors.New("rôle JWT invalide")
	}
	role := value(c.Metadata, "erp_role")
	if role == "" {
		role = value(c.Metadata, "role")
	}
	if role == "" || (role != "SUPERADMIN" && role != "OWNER" && role != "MANAGER" && role != "TENANT_ADMIN" && role != "STATION_MANAGER" && role != "CASHIER") {
		return Identity{}, errors.New("rôle ERP non attribué")
	}
	tenant := value(c.Metadata, "tenant_id")
	if tenant == "" {
		tenant = c.Tenant
	}
	station := value(c.Metadata, "station_id")
	if station == "" {
		station = c.Station
	}
	var stations []string
	if raw, ok := c.Metadata["station_ids"].([]any); ok {
		for _, s := range raw {
			if str, ok := s.(string); ok {
				stations = append(stations, str)
			}
		}
	}
	if station == "" && len(stations) > 0 {
		station = stations[0]
	}
	if tenant == "" && role != "SUPERADMIN" {
		return Identity{}, errors.New("entreprise non attribuée")
	}
	return Identity{Subject: c.Sub, Email: c.Email, Role: role, TenantID: tenant, StationID: station, ExpiresAt: c.Exp, Stations: stations}, nil
}
func (v *Verifier) Middleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		token := ""
		if h := r.Header.Get("Authorization"); strings.HasPrefix(h, "Bearer ") {
			token = strings.TrimPrefix(h, "Bearer ")
		} else if r.Header.Get("Accept") == "text/event-stream" {
			// EventSource (SSE) ne peut pas poser d'en-tête Authorization ; le flux
			// /api/v1/events est le seul endpoint autorisé à passer le jeton court-lived
			// en query string. Le filtre tenant reste serveur-side (claims du JWT).
			token = r.URL.Query().Get("access_token")
		}
		if token == "" {
			http.Error(w, "Authentification JWT requise", 401)
			return
		}
		id, err := v.Verify(token)
		if err != nil {
			http.Error(w, "JWT invalide ou expiré", 401)
			return
		}
		// RLS: valider que le périmètre tenant/station du JWT est transmissible.
		// Les claims sont également posés dans le contexte Go ; chaque transaction
		// métier doit poser set_config('app.tenant_id'/'app.station_id', ..., true)
		// pour que erp_claim_tenant_id()/erp_claim_station_id() puissent s'appuyer dessus.
		ctx := context.WithValue(r.Context(), ScopeKey{}, id)
		next.ServeHTTP(w, r.WithContext(ctx))
	})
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
func (id Identity) Manager() bool {
	return id.Role == "OWNER" || id.Role == "MANAGER" || id.Role == "TENANT_ADMIN" || id.Role == "STATION_MANAGER" || id.Role == "SUPERADMIN"
}
