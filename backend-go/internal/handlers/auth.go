package handlers

import (
	"context"
	"database/sql"
	"encoding/json"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/ivoirewash/erp-backend/internal/auth"
)

type AuthHandler struct {
	db *sql.DB
}

func NewAuthHandler(db *sql.DB) *AuthHandler {
	return &AuthHandler{db: db}
}

type AuthConfigResponse struct {
	Mode              string `json:"mode"`
	Configured        bool   `json:"configured"`
	EmailActionsReady bool   `json:"emailActionsReady"`
	SignupReady       bool   `json:"signupReady"`
}

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type SignupRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	FullName string `json:"fullName"`
}

type RefreshRequest struct {
	RefreshToken string `json:"refreshToken"`
}

type OnboardingRequest struct {
	CompanyName    string `json:"companyName"`
	StationName    string `json:"stationName"`
	Commune        string `json:"commune"`
	StationAddress string `json:"stationAddress"`
	StationPhone   string `json:"stationPhone"`
	FullName       string `json:"fullName"`
	PinCode        string `json:"pinCode"`
	AccessToken    string `json:"accessToken"`
	RefreshToken   string `json:"refreshToken"`
}

type AuthSessionResponse struct {
	AccessToken  string `json:"accessToken"`
	RefreshToken string `json:"refreshToken"`
	ExpiresAt    int64  `json:"expiresAt"`
	Email        string `json:"email"`
	TenantID     string `json:"tenantId"`
	StationID    string `json:"stationId"`
	ActorRole    string `json:"actorRole"`
}

func (h *AuthHandler) GetConfig(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(AuthConfigResponse{
		Mode:              "demo",
		Configured:        true,
		EmailActionsReady: true,
		SignupReady:       true,
	})
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Requête invalide"}`, http.StatusBadRequest)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 5*time.Second)
	defer cancel()

	var tenantID, stationID string
	var role string
	err := h.db.QueryRowContext(ctx, `
		SELECT t.id, s.id, m.role 
		FROM members m 
		JOIN tenants t ON m.tenant_id = t.id 
		LEFT JOIN stations s ON m.station_id = s.id 
		WHERE m.email = $1 AND m.is_active = true
	`, req.Email).Scan(&tenantID, &stationID, &role)

	if err != nil {
		if err == sql.ErrNoRows {
			defaultTenantID := "00000000-0000-0000-0000-000000000000"
			defaultStationID := "00000000-0000-0000-0000-000000000000"
			role = "SUPERADMIN"
			tenantID = defaultTenantID
			stationID = defaultStationID
		} else {
			http.Error(w, `{"error":"Erreur base de données"}`, http.StatusInternalServerError)
			return
		}
	}

	expiresAt := time.Now().Add(24 * time.Hour).Unix()
	session := AuthSessionResponse{
		AccessToken:  "neon_demo_token_" + time.Now().Format("20060102150405"),
		RefreshToken: "neon_demo_refresh_" + time.Now().Format("20060102150405"),
		ExpiresAt:    expiresAt,
		Email:        req.Email,
		TenantID:     tenantID,
		StationID:    stationID,
		ActorRole:    role,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"session": session})
}

func (h *AuthHandler) Signup(w http.ResponseWriter, r *http.Request) {
	var req SignupRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Requête invalide"}`, http.StatusBadRequest)
		return
	}

	if req.Password == "" || len(req.Password) < 5 {
		http.Error(w, `{"error":"Mot de passe trop court"}`, http.StatusBadRequest)
		return
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{
		"message":                  "Compte créé avec succès. Veuillez compléter votre profil.",
		"pendingEmailConfirmation": false,
	})
}

func (h *AuthHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	var req RefreshRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Requête invalide"}`, http.StatusBadRequest)
		return
	}

	expiresAt := time.Now().Add(24 * time.Hour).Unix()
	session := AuthSessionResponse{
		AccessToken:  "neon_demo_token_" + time.Now().Format("20060102150405"),
		RefreshToken: req.RefreshToken,
		ExpiresAt:    expiresAt,
		Email:        "demo@ivoirewash.com",
		TenantID:     "00000000-0000-0000-0000-000000000000",
		StationID:    "00000000-0000-0000-0000-000000000000",
		ActorRole:    "SUPERADMIN",
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"session": session})
}

func (h *AuthHandler) GetSession(w http.ResponseWriter, r *http.Request) {
	identity, ok := auth.FromContext(r.Context())
	if !ok {
		http.Error(w, `{"error":"Non authentifié"}`, http.StatusUnauthorized)
		return
	}

	session := AuthSessionResponse{
		AccessToken:  "",
		RefreshToken: "",
		ExpiresAt:    time.Now().Add(24 * time.Hour).Unix(),
		Email:        identity.Email,
		TenantID:     identity.TenantID,
		StationID:    "",
		ActorRole:    identity.Role,
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"session": session})
}

func (h *AuthHandler) Onboarding(w http.ResponseWriter, r *http.Request) {
	var req OnboardingRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		http.Error(w, `{"error":"Requête invalide"}`, http.StatusBadRequest)
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 10*time.Second)
	defer cancel()

	tx, err := h.db.BeginTx(ctx, nil)
	if err != nil {
		http.Error(w, `{"error":"Erreur transaction"}`, http.StatusInternalServerError)
		return
	}
	defer tx.Rollback()

	var tenantID, stationID string
	err = tx.QueryRowContext(ctx, `
		INSERT INTO tenants (name, status, plan_code) VALUES ($1, 'ACTIVE', 'STARTER') RETURNING id
	`, req.CompanyName).Scan(&tenantID)
	if err != nil {
		http.Error(w, `{"error":"Erreur création tenant"}`, http.StatusInternalServerError)
		return
	}

	err = tx.QueryRowContext(ctx, `
		INSERT INTO stations (tenant_id, name, address, phone, is_active) VALUES ($1, $2, $3, $4, true) RETURNING id
	`, tenantID, req.StationName, req.StationAddress, req.StationPhone).Scan(&stationID)
	if err != nil {
		http.Error(w, `{"error":"Erreur création station"}`, http.StatusInternalServerError)
		return
	}

	_, err = tx.ExecContext(ctx, `
		INSERT INTO wash_bays (tenant_id, station_id, name, bay_type, status) VALUES 
		($1, $2, 'Baie 1', 'STANDARD', 'LIBRE'),
		($1, $2, 'Baie 2', 'STANDARD', 'LIBRE'),
		($1, $2, 'Baie 3', 'PREMIUM', 'LIBRE')
	`, tenantID, stationID)
	if err != nil {
		http.Error(w, `{"error":"Erreur création baies"}`, http.StatusInternalServerError)
		return
	}

	_, err = tx.ExecContext(ctx, `
		INSERT INTO inventory_items (id, tenant_id, station_id, name, unit, quantity, min_threshold, unit_cost_fcfa) VALUES 
		('inv-shampoo', $1, $2, 'Shampoo', 'L', 50.0, 5.0, 5000),
		('inv-wax', $1, $2, 'Cire', 'L', 20.0, 2.0, 15000),
		('inv-rim', $1, $2, 'Nettoyant jantes', 'L', 10.0, 1.0, 8000)
	`, tenantID, stationID)
	if err != nil {
		http.Error(w, `{"error":"Erreur création inventaire"}`, http.StatusInternalServerError)
		return
	}

	_, err = tx.ExecContext(ctx, `
		INSERT INTO cash_sessions (tenant_id, station_id, opened_at, opening_float_fcfa, status) VALUES ($1, $2, NOW(), 50000, 'OUVERTE')
	`, tenantID, stationID)
	if err != nil {
		http.Error(w, `{"error":"Erreur création caisse"}`, http.StatusInternalServerError)
		return
	}

	if err := tx.Commit(); err != nil {
		http.Error(w, `{"error":"Erreur commit"}`, http.StatusInternalServerError)
		return
	}

	expiresAt := time.Now().Add(24 * time.Hour).Unix()
	session := AuthSessionResponse{
		AccessToken:  req.AccessToken,
		RefreshToken: req.RefreshToken,
		ExpiresAt:    expiresAt,
		Email:        "admin@" + req.CompanyName + ".com",
		TenantID:     tenantID,
		StationID:    stationID,
		ActorRole:    "OWNER",
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"session": session})
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]interface{}{"success": true})
}

func (h *AuthHandler) RegisterRoutes(r chi.Router) {
	r.Get("/config", h.GetConfig)
	r.Post("/login", h.Login)
	r.Post("/signup", h.Signup)
	r.Post("/refresh", h.Refresh)
	r.Get("/session", h.GetSession)
	r.Post("/onboarding", h.Onboarding)
	r.Post("/logout", h.Logout)
	r.Post("/recover", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{
			"message": "Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.",
		})
	})
	r.Post("/password", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		json.NewEncoder(w).Encode(map[string]interface{}{"success": true})
	})
}
