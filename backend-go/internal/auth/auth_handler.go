package auth

import (
	"encoding/json"
	"errors"
	"io"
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
	Mode      string `json:"mode"`
	Configured bool  `json:"configured"`
	Provider  string `json:"provider"`
}

type AuthHandler struct {
	verifier    *Verifier
	supabaseURL string
	anonKey     string
}

func NewAuthHandler(verifier *Verifier, supabaseURL, anonKey string) *AuthHandler {
	return &AuthHandler{
		verifier:    verifier,
		supabaseURL: strings.TrimRight(supabaseURL, "/"),
		anonKey:     anonKey,
	}
}

func (h *AuthHandler) Login(w http.ResponseWriter, r *http.Request) {
	if h.supabaseURL == "" || h.anonKey == "" {
		replyJSON(w, 503, map[string]string{"error": "Authentification Supabase non configuree cote serveur"})
		return
	}
	var req LoginRequest
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil {
		replyJSON(w, 400, map[string]string{"error": "Payload JSON invalide"})
		return
	}
	if strings.TrimSpace(req.Email) == "" || strings.TrimSpace(req.Password) == "" {
		replyJSON(w, 400, map[string]string{"error": "E-mail et mot de passe requis"})
		return
	}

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
		replyJSON(w, 502, map[string]string{"error": "Service d'authentification indisponible"})
		return
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(resp.Body)

	if resp.StatusCode != 200 {
		replyJSON(w, 401, map[string]string{"error": "Identifiants invalides"})
		return
	}

	var supResp struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
		TokenType    string `json:"token_type"`
		User         struct {
			ID            string         `json:"id"`
			Email         string         `json:"email"`
			AppMetadata   map[string]any `json:"app_metadata"`
		} `json:"user"`
	}
	if err := json.Unmarshal(respBody, &supResp); err != nil {
		replyJSON(w, 500, map[string]string{"error": "Reponse authentification invalide"})
		return
	}

	id, err := h.verifier.Verify(supResp.AccessToken)
	if err != nil {
		replyJSON(w, 401, map[string]string{"error": "Jeton d'acces invalide: " + err.Error()})
		return
	}

	if id.Role == "SUPERADMIN" {
		replyJSON(w, 403, map[string]string{"error": "Utilisez l'entree /admin pour le SuperAdmin"})
		return
	}
	if id.TenantID == "" {
		replyJSON(w, 403, map[string]string{"error": "Aucune entreprise attachee a ce compte"})
		return
	}

	expiresAt := time.Now().Unix() + supResp.ExpiresIn
	if supResp.ExpiresIn <= 0 {
		expiresAt = time.Now().Add(24 * time.Hour).Unix()
	}

	replyJSON(w, 200, LoginResponse{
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
	if h.supabaseURL == "" || h.anonKey == "" {
		replyJSON(w, 503, map[string]string{"error": "Authentification Supabase non configuree cote serveur"})
		return
	}
	var req struct {
		RefreshToken string `json:"refreshToken"`
	}
	if err := json.NewDecoder(r.Body).Decode(&req); err != nil || req.RefreshToken == "" {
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
		replyJSON(w, 502, map[string]string{"error": "Service d'authentification indisponible"})
		return
	}
	defer resp.Body.Close()
	respBody, _ := io.ReadAll(resp.Body)

	if resp.StatusCode != 200 {
		replyJSON(w, 401, map[string]string{"error": "Jeton de rafraîchissement invalide ou expire"})
		return
	}

	var supResp struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int64  `json:"expires_in"`
		User         struct {
			ID            string         `json:"id"`
			Email         string         `json:"email"`
			AppMetadata   map[string]any `json:"app_metadata"`
		} `json:"user"`
	}
	if err := json.Unmarshal(respBody, &supResp); err != nil {
		replyJSON(w, 500, map[string]string{"error": "Reponse d'authentification invalide"})
		return
	}

	id, err := h.verifier.Verify(supResp.AccessToken)
	if err != nil {
		replyJSON(w, 401, map[string]string{"error": "Jeton d'acces invalide: " + err.Error()})
		return
	}

	expiresAt := time.Now().Unix() + supResp.ExpiresIn
	if supResp.ExpiresIn <= 0 {
		expiresAt = time.Now().Add(24 * time.Hour).Unix()
	}

	replyJSON(w, 200, LoginResponse{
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
			reqSup.Header.Set("Authorization", "Bearer "+h.anonKey)
			reqSup.Header.Set("X-Supabase-Auth", authHeader)
			client := &http.Client{Timeout: 5 * time.Second}
			_, _ = client.Do(reqSup)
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
		replyJSON(w, 401, map[string]string{"error": "Jeton invalide ou expire: " + err.Error()})
		return
	}
	replyJSON(w, 200, SessionResponse{
		Subject:   id.Subject,
		Email:     id.Email,
		Role:      id.Role,
		TenantID:  id.TenantID,
		StationID: id.StationID,
		Stations:  id.Stations,
		ExpiresAt: time.Now().Add(24 * time.Hour).Unix(),
	})
}

func (h *AuthHandler) Config(w http.ResponseWriter, r *http.Request) {
	configured := h.supabaseURL != "" && h.anonKey != ""
	mode := "demo"
	if configured {
		mode = "supabase"
	}
	replyJSON(w, 200, ConfigResponse{
		Mode:       mode,
		Configured: configured,
		Provider:   "supabase",
	})
}

func replyJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

var _ = errors.New
