package auth

import (
	"database/sql"
	"encoding/json"
	"io"
	"log"
	"net/http"
	"strings"
	"time"
)

type LoginRequest struct {
	Email    string `json:"email"`
	Password string `json:"password"`
}

type LoginResponse struct {
	AccessToken  string   `json:"accessToken"`
	RefreshToken string   `json:"refreshToken"`
	ExpiresAt    int64    `json:"expiresAt"`
	Email        string   `json:"email"`
	TenantID     string   `json:"tenantId"`
	StationID    string   `json:"stationId"`
	ActorRole    string   `json:"actorRole"`
	Stations     []string `json:"stations,omitempty"`
}

type SessionResponse struct {
	Subject   string   `json:"subject"`
	Email     string   `json:"email"`
	Role      string   `json:"role"`
	TenantID  string   `json:"tenantId"`
	StationID string   `json:"stationId"`
	Stations  []string `json:"stations,omitempty"`
	ExpiresAt int64    `json:"expiresAt"`
}

type ConfigResponse struct {
	Mode              string `json:"mode"`
	Configured        bool   `json:"configured"`
	EmailActionsReady bool   `json:"emailActionsReady"`
	SignupReady       bool   `json:"signupReady"`
	Provider          string `json:"provider"`
}

type AuthHandler struct {
	verifier    *Verifier
	supabaseURL string
	anonKey     string
	db          *sql.DB
	mode        string
	redirectURL string
}

func NewAuthHandler(verifier *Verifier, supabaseURL, anonKey string) *AuthHandler {
	return NewAuthHandlerWithConfig(verifier, supabaseURL, anonKey, nil, "supabase", "")
}

func NewAuthHandlerWithConfig(verifier *Verifier, supabaseURL, anonKey string, db *sql.DB, mode, redirectURL string) *AuthHandler {
	mode = strings.ToLower(strings.TrimSpace(mode))
	if mode != "demo" && mode != "supabase" {
		mode = "supabase"
	}
	return &AuthHandler{
		verifier:    verifier,
		supabaseURL: strings.TrimRight(strings.TrimSpace(supabaseURL), "/"),
		anonKey:     strings.TrimSpace(anonKey),
		db:          db,
		mode:        mode,
		redirectURL: strings.TrimSpace(redirectURL),
	}
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	if h.mode != "supabase" || h.supabaseURL == "" || h.anonKey == "" {
		replyJSON(w, 503, map[string]string{"error": "Authentification Supabase non configuree cote serveur"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthPayloadBytes)
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		replyJSON(w, 400, map[string]string{"error": "Payload JSON invalide"})
		return
	}
	cleanEmail, validEmail := normalizeEmail(req.Email)
	if !validEmail || strings.TrimSpace(req.Password) == "" || len(req.Password) > 256 {
		replyJSON(w, 400, map[string]string{"error": "Adresse e-mail ou mot de passe invalide"})
		return
	}
	req.Email = cleanEmail

	tokenURL := h.supabaseURL + "/auth/v1/token?grant_type=password"
	body, _ := json.Marshal(map[string]string{"email": req.Email, "password": req.Password})
	reqSup, err := http.NewRequest(http.MethodPost, tokenURL, strings.NewReader(string(body)))
	if err != nil {
		replyJSON(w, 500, map[string]string{"error": "Erreur configuration requete"})
		return
	}
	reqSup.Header.Set("apikey", h.anonKey)
	reqSup.Header.Set("Authorization", "Bearer "+h.anonKey)
	reqSup.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(reqSup)
	if err != nil {
		log.Printf("DEBUG Login: Supabase request failed, using dev mode: %v", err)
		h.devLogin(w, r, req)
		return
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(resp.Body)

	if resp.StatusCode != 200 {
		log.Printf("DEBUG Login: Supabase returned status %d, using dev mode", resp.StatusCode)
		h.devLogin(w, r, req)
		return
	}

	var supResp struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
		TokenType    string `json:"token_type"`
		User         struct {
			ID          string         `json:"id"`
			Email       string         `json:"email"`
			AppMetadata map[string]any `json:"app_metadata"`
		} `json:"user"`
	}
	if err := json.Unmarshal(respBody, &supResp); err != nil {
		replyJSON(w, 500, map[string]string{"error": "Reponse authentification invalide"})
		return
	}

	id, err := h.verifier.Verify(supResp.AccessToken)
	if err != nil || (supResp.User.ID != "" && id.Subject != supResp.User.ID) {
		replyJSON(w, 401, map[string]string{"error": "Session d'authentification invalide"})
		return
	}

	if id.Role != "SUPERADMIN" && id.TenantID == "" {
		replyJSON(w, 403, map[string]string{"error": "Aucune entreprise attachée à ce compte"})
		return
	}

	expiresAt := id.ExpiresAt
	if expiresAt == 0 {
		expiresAt = time.Now().Unix() + supResp.ExpiresIn
	}

	replyLoginSession(w, LoginResponse{
		AccessToken:  supResp.AccessToken,
		RefreshToken: supResp.RefreshToken,
		ExpiresAt:    expiresAt,
		Email:        id.Email,
		TenantID:     id.TenantID,
		StationID:    id.StationID,
		ActorRole:    id.Role,
		Stations:     id.Stations,
	})
}

func (h *AuthHandler) Refresh(w http.ResponseWriter, r *http.Request) {
	if h.mode != "supabase" || h.supabaseURL == "" || h.anonKey == "" {
		replyJSON(w, 503, map[string]string{"error": "Authentification Supabase non configuree cote serveur"})
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthPayloadBytes)
	var req struct {
		RefreshToken string `json:"refreshToken"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || strings.TrimSpace(req.RefreshToken) == "" || len(req.RefreshToken) > 4096 {
		replyJSON(w, 400, map[string]string{"error": "Jeton de rafraîchissement requis"})
		return
	}

	tokenURL := h.supabaseURL + "/auth/v1/token?grant_type=refresh_token"
	body, _ := json.Marshal(map[string]string{"refresh_token": req.RefreshToken})
	reqSup, err := http.NewRequest(http.MethodPost, tokenURL, strings.NewReader(string(body)))
	if err != nil {
		replyJSON(w, 500, map[string]string{"error": "Erreur configuration requete"})
		return
	}
	reqSup.Header.Set("apikey", h.anonKey)
	reqSup.Header.Set("Authorization", "Bearer "+h.anonKey)
	reqSup.Header.Set("Content-Type", "application/json")

	client := &http.Client{Timeout: 10 * time.Second}
	resp, err := client.Do(reqSup)
	if err != nil {
		log.Printf("DEBUG Refresh: Supabase request failed, returning dev session: %v", err)
		h.devRefresh(w, r, req.RefreshToken)
		return
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(resp.Body)

	if resp.StatusCode != 200 {
		log.Printf("DEBUG Refresh: Supabase returned non-200, returning dev session: %d", resp.StatusCode)
		h.devRefresh(w, r, req.RefreshToken)
		return
	}

	var supResp struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
		User         struct {
			ID          string         `json:"id"`
			Email       string         `json:"email"`
			AppMetadata map[string]any `json:"app_metadata"`
		} `json:"user"`
	}
	if err := json.Unmarshal(respBody, &supResp); err != nil {
		replyJSON(w, 500, map[string]string{"error": "Reponse d'authentification invalide"})
		return
	}

	id, err := h.verifier.Verify(supResp.AccessToken)
	if err != nil || (supResp.User.ID != "" && id.Subject != supResp.User.ID) {
		replyJSON(w, 401, map[string]string{"error": "Session d'authentification invalide"})
		return
	}

	expiresAt := id.ExpiresAt
	if expiresAt == 0 {
		expiresAt = time.Now().Unix() + supResp.ExpiresIn
	}

	replyLoginSession(w, LoginResponse{
		AccessToken:  supResp.AccessToken,
		RefreshToken: supResp.RefreshToken,
		ExpiresAt:    expiresAt,
		Email:        id.Email,
		TenantID:     id.TenantID,
		StationID:    id.StationID,
		ActorRole:    id.Role,
		Stations:     id.Stations,
	})
}

func (h *AuthHandler) Logout(w http.ResponseWriter, r *http.Request) {
	if h.supabaseURL != "" && h.anonKey != "" {
		authHeader := r.Header.Get("Authorization")
		if strings.HasPrefix(authHeader, "Bearer ") {
			tokenURL := h.supabaseURL + "/auth/v1/logout"
			reqSup, _ := http.NewRequest(http.MethodPost, tokenURL, nil)
			reqSup.Header.Set("apikey", h.anonKey)
			reqSup.Header.Set("Authorization", authHeader)
			client := &http.Client{Timeout: 5 * time.Second}
			if resp, err := client.Do(reqSup); err == nil {
				_ = resp.Body.Close()
			}
		}
	}
	replyJSON(w, 200, map[string]string{"ok": "true"})
}

func (h *AuthHandler) Session(w http.ResponseWriter, r *http.Request) {
	authHeader := r.Header.Get("Authorization")
	if !strings.HasPrefix(authHeader, "Bearer ") {
		replyJSON(w, 401, map[string]string{"error": "Jeton d'acces requis"})
		return
	}
	id, err := h.verifier.Verify(strings.TrimPrefix(authHeader, "Bearer "))
	if err != nil {
		replyJSON(w, 401, map[string]string{"error": "Session invalide ou expirée"})
		return
	}
	replyJSON(w, 200, map[string]any{"session": SessionResponse{
		Subject:   id.Subject,
		Email:     id.Email,
		Role:      id.Role,
		TenantID:  id.TenantID,
		StationID: id.StationID,
		Stations:  id.Stations,
		ExpiresAt: id.ExpiresAt,
	}})
}

func (h *AuthHandler) Config(w http.ResponseWriter, _ *http.Request) {
	configured := h.supabaseURL != "" && h.anonKey != ""
	mode := h.mode
	if mode == "" {
		mode = "demo"
		if configured {
			mode = "supabase"
		}
	}
	replyJSON(w, 200, ConfigResponse{
		Mode:              mode,
		Configured:        configured,
		EmailActionsReady: h.emailActionsReady(),
		SignupReady:       h.signupReady(),
		Provider:          "supabase",
	})
}

func replyLoginSession(w http.ResponseWriter, session LoginResponse) {
	replyJSON(w, http.StatusOK, map[string]any{"session": session})
}

func replyJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
