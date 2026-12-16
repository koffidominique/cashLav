package auth

import (
	"context"
	"database/sql"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/mail"
	"net/url"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"github.com/google/uuid"
)

const maxAuthPayloadBytes = 64 << 10

type signupInput struct {
	Email    string `json:"email"`
	Password string `json:"password"`
	FullName string `json:"fullName"`
}

type recoveryInput struct {
	Email string `json:"email"`
}

type passwordUpdateInput struct {
	Password string `json:"password"`
}

type onboardingInput struct {
	CompanyName    string `json:"companyName"`
	StationName    string `json:"stationName"`
	Commune        string `json:"commune"`
	StationAddress string `json:"stationAddress,omitempty"`
	StationPhone   string `json:"stationPhone,omitempty"`
	AccessToken    string `json:"accessToken"`
	RefreshToken   string `json:"refreshToken"`
	FullName       string `json:"fullName,omitempty"`
}

type signupResponse struct {
	Message                 string `json:"message"`
	PendingEmailConfirmation bool   `json:"pendingEmailConfirmation"`
	AccessToken             string `json:"accessToken,omitempty"`
	RefreshToken            string `json:"refreshToken,omitempty"`
}

type onboardingResponse struct {
	OK        bool         `json:"ok"`
	TenantID  string       `json:"tenantId"`
	StationID string       `json:"stationId"`
	Session   LoginResponse `json:"session"`
}

type supabaseUser struct {
	ID                string         `json:"id"`
	Email             string         `json:"email"`
	EmailConfirmedAt  string         `json:"email_confirmed_at"`
	ConfirmedAt       string         `json:"confirmed_at"`
	AppMetadata       map[string]any `json:"app_metadata"`
	UserMetadata      map[string]any `json:"user_metadata"`
}

type supabaseSession struct {
	AccessToken  string       `json:"access_token"`
	RefreshToken string       `json:"refresh_token"`
	ExpiresIn    int64        `json:"expires_in"`
	User         supabaseUser `json:"user"`
}

func (h *AuthHandler) emailActionsReady() bool {
	if h.mode != "supabase" || h.supabaseURL == "" || h.anonKey == "" || h.redirectURL == "" {
		return false
	}
	u, err := url.Parse(h.redirectURL)
	return err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" && u.User == nil
}

func decodeAuthPayload(w http.ResponseWriter, r *http.Request, target any) bool {
	r.Body = http.MaxBytesReader(w, r.Body, maxAuthPayloadBytes)
	decoder := json.NewDecoder(r.Body)
	decoder.DisallowUnknownFields()
	if err := decoder.Decode(target); err != nil {
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload JSON invalide"})
		return false
	}
	var trailing any
	if err := decoder.Decode(&trailing); !errors.Is(err, io.EOF) {
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Payload JSON invalide"})
		return false
	}
	return true
}

func normalizeEmail(raw string) (string, bool) {
	email := strings.TrimSpace(raw)
	parsed, err := mail.ParseAddress(email)
	if err != nil || parsed.Address != email || !strings.Contains(parsed.Address, "@") {
		return "", false
	}
	return strings.ToLower(parsed.Address), true
}

func cleanText(raw string, minRunes, maxRunes int) (string, bool) {
	value := strings.TrimSpace(raw)
	n := utf8.RuneCountInString(value)
	return value, n >= minRunes && n <= maxRunes
}

func cleanOptionalPhone(raw string) (string, bool) {
	value, valid := cleanText(raw, 0, 32)
	if !valid || value == "" {
		return value, valid
	}
	digits := 0
	for _, char := range value {
		if unicode.IsDigit(char) {
			digits++
			continue
		}
		if !strings.ContainsRune("+ ()-.", char) {
			return "", false
		}
	}
	return value, digits >= 6
}

func (h *AuthHandler) supabaseRequest(ctx context.Context, method, path string, payload any, accessToken string, useRedirect bool) ([]byte, int, error) {
	var body io.Reader
	if payload != nil {
		encoded, err := json.Marshal(payload)
		if err != nil {
			return nil, 0, err
		}
		body = strings.NewReader(string(encoded))
	}
	endpoint := h.supabaseURL + path
	if useRedirect {
		parsed, err := url.Parse(endpoint)
		if err != nil {
			return nil, 0, err
		}
		query := parsed.Query()
		query.Set("redirect_to", h.redirectURL)
		parsed.RawQuery = query.Encode()
		endpoint = parsed.String()
	}
	request, err := http.NewRequestWithContext(ctx, method, endpoint, body)
	if err != nil {
		return nil, 0, err
	}
	request.Header.Set("apikey", h.anonKey)
	if accessToken == "" {
		request.Header.Set("Authorization", "Bearer "+h.anonKey)
	} else {
		request.Header.Set("Authorization", "Bearer "+accessToken)
	}
	if payload != nil {
		request.Header.Set("Content-Type", "application/json")
	}
	client := &http.Client{Timeout: 10 * time.Second}
	response, err := client.Do(request)
	if err != nil {
		return nil, 0, err
	}
	defer response.Body.Close()
	responseBody, err := io.ReadAll(io.LimitReader(response.Body, 1<<20))
	if err != nil {
		return nil, response.StatusCode, err
	}
	return responseBody, response.StatusCode, nil
}

func (h *AuthHandler) signupReady() bool {
	if !h.emailActionsReady() || h.db == nil {
		return false
	}
	ctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
	defer cancel()
	var schemaReady bool
	err := h.db.QueryRowContext(ctx, `SELECT
		to_regclass('public.tenants') IS NOT NULL
		AND to_regclass('public.stations') IS NOT NULL
		AND to_regclass('public.subscription_plans') IS NOT NULL
		AND to_regclass('public.erp_memberships') IS NOT NULL
		AND to_regclass('public.station_settings') IS NOT NULL
		AND to_regclass('public.user_profiles') IS NOT NULL
		AND to_regclass('public.tenant_members') IS NOT NULL
		AND to_regclass('public.station_memberships') IS NOT NULL
		AND to_regclass('public.tenant_service_package_settings') IS NOT NULL
		AND NOT EXISTS (
			SELECT 1 FROM (VALUES
				('tenants','id'),('tenants','name'),('tenants','slug'),('tenants','plan_code'),('tenants','status'),('tenants','owner_email'),('tenants','created_at'),
				('stations','id'),('stations','tenant_id'),('stations','code'),('stations','name'),('stations','commune'),('stations','address'),('stations','is_active'),('stations','created_at'),
				('subscription_plans','code'),('subscription_plans','name'),('subscription_plans','monthly_price_fcfa'),('subscription_plans','entitlements'),('subscription_plans','description'),('subscription_plans','updated_at'),
				('erp_memberships','user_id'),('erp_memberships','tenant_id'),('erp_memberships','station_id'),('erp_memberships','station_ids'),('erp_memberships','role'),('erp_memberships','created_at'),
				('station_settings','station_id'),('station_settings','phone'),('station_settings','receipt_footer'),('station_settings','default_opening_float_fcfa'),
				('user_profiles','auth_user_id'),('user_profiles','email'),('user_profiles','full_name'),('user_profiles','updated_at'),
				('tenant_members','user_id'),('tenant_members','tenant_id'),('tenant_members','role'),('tenant_members','invited_by'),('tenant_members','status'),('tenant_members','created_at'),('tenant_members','updated_at'),
				('station_memberships','user_id'),('station_memberships','station_id'),('station_memberships','role'),('station_memberships','is_primary'),('station_memberships','created_at'),
				('tenant_service_package_settings','tenant_id'),('tenant_service_package_settings','package_id'),('tenant_service_package_settings','duration_minutes'),('tenant_service_package_settings','commission_rate'),('tenant_service_package_settings','prices_fcfa')
			) AS required_columns(table_name,column_name)
			WHERE NOT EXISTS (
				SELECT 1 FROM information_schema.columns c
				WHERE c.table_schema='public' AND c.table_name=required_columns.table_name AND c.column_name=required_columns.column_name
			)
		)
		AND to_regprocedure('public.erp_sync_membership_claims()') IS NOT NULL
		AND EXISTS (
			SELECT 1 FROM pg_trigger
			WHERE tgrelid=to_regclass('public.erp_memberships')
				AND tgname='trg_erp_membership_claims' AND NOT tgisinternal AND tgenabled <> 'D'
		)`).Scan(&schemaReady)
	if err != nil || !schemaReady {
		return false
	}
	var starterExists bool
	if err := h.db.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM subscription_plans WHERE code='STARTER')`).Scan(&starterExists); err != nil {
		return false
	}
	return starterExists
}

func (h *AuthHandler) SignUp(w http.ResponseWriter, r *http.Request) {
	if !h.signupReady() {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "L'inscription n'est pas prête. Vérifiez le callback Supabase, les migrations requises et le forfait STARTER."})
		return
	}
	var in signupInput
	if !decodeAuthPayload(w, r, &in) {
		return
	}
	email, validEmail := normalizeEmail(in.Email)
	fullName, validName := cleanText(in.FullName, 2, 120)
	if !validEmail || !validName || utf8.RuneCountInString(in.Password) < 10 || len(in.Password) > 256 {
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Vérifiez l'adresse e-mail, le nom et le mot de passe (10 caractères minimum)"})
		return
	}

	body, status, err := h.supabaseRequest(r.Context(), http.MethodPost, "/auth/v1/signup", map[string]any{
		"email":    email,
		"password": in.Password,
		"data":     map[string]string{"full_name": fullName},
	}, "", true)
	if err != nil {
		replyJSON(w, http.StatusBadGateway, map[string]string{"error": "Service d'inscription temporairement indisponible"})
		return
	}
	if status < 200 || status >= 300 {
		if status >= 500 || status == http.StatusTooManyRequests {
			replyJSON(w, http.StatusBadGateway, map[string]string{"error": "Service d'inscription temporairement indisponible"})
			return
		}
		// Ne jamais différencier ici une adresse déjà enregistrée d'une adresse inconnue.
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Inscription impossible. Vérifiez les champs et les réglages de confirmation e-mail."})
		return
	}

	var session supabaseSession
	_ = json.Unmarshal(body, &session)
	hasSession := session.AccessToken != "" && session.RefreshToken != ""
	replyJSON(w, http.StatusOK, signupResponse{
		Message:                  "Si cette adresse peut être inscrite, un e-mail de confirmation va être envoyé.",
		PendingEmailConfirmation: !hasSession,
		AccessToken:              session.AccessToken,
		RefreshToken:             session.RefreshToken,
	})
}

func (h *AuthHandler) RecoverPassword(w http.ResponseWriter, r *http.Request) {
	if !h.emailActionsReady() {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "La récupération par e-mail n'est pas configurée sur ce serveur"})
		return
	}
	var in recoveryInput
	if !decodeAuthPayload(w, r, &in) {
		return
	}
	email, ok := normalizeEmail(in.Email)
	if !ok {
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Adresse e-mail invalide"})
		return
	}
	_, status, err := h.supabaseRequest(r.Context(), http.MethodPost, "/auth/v1/recover", map[string]string{"email": email}, "", true)
	if err != nil || status >= 500 {
		replyJSON(w, http.StatusBadGateway, map[string]string{"error": "Service de récupération temporairement indisponible"})
		return
	}
	if status == http.StatusTooManyRequests {
		replyJSON(w, http.StatusTooManyRequests, map[string]string{"error": "Trop de demandes. Réessayez dans quelques minutes."})
		return
	}
	// Réponse identique pour une adresse connue ou inconnue (anti-énumération).
	replyJSON(w, http.StatusOK, map[string]string{"message": "Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé."})
}

func (h *AuthHandler) UpdatePassword(w http.ResponseWriter, r *http.Request) {
	if h.supabaseURL == "" || h.anonKey == "" || h.mode != "supabase" {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Authentification Supabase non configurée côté serveur"})
		return
	}
	authHeader := strings.TrimSpace(r.Header.Get("Authorization"))
	if !strings.HasPrefix(authHeader, "Bearer ") || strings.TrimSpace(strings.TrimPrefix(authHeader, "Bearer ")) == "" {
		replyJSON(w, http.StatusUnauthorized, map[string]string{"error": "Lien de récupération invalide ou expiré"})
		return
	}
	var in passwordUpdateInput
	if !decodeAuthPayload(w, r, &in) {
		return
	}
	if utf8.RuneCountInString(in.Password) < 10 || len(in.Password) > 256 {
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Le mot de passe doit contenir au moins 10 caractères"})
		return
	}
	_, status, err := h.supabaseRequest(r.Context(), http.MethodPut, "/auth/v1/user", map[string]string{"password": in.Password}, strings.TrimPrefix(authHeader, "Bearer "), false)
	if err != nil {
		replyJSON(w, http.StatusBadGateway, map[string]string{"error": "Service de compte temporairement indisponible"})
		return
	}
	if status == http.StatusUnauthorized {
		replyJSON(w, http.StatusUnauthorized, map[string]string{"error": "Lien de récupération invalide ou expiré"})
		return
	}
	if status < 200 || status >= 300 {
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Le mot de passe n'a pas pu être modifié"})
		return
	}
	replyJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

func (h *AuthHandler) Onboard(w http.ResponseWriter, r *http.Request) {
	if !h.signupReady() {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "L'inscription d'entreprise n'est pas encore prête. Vérifiez la configuration Auth, les migrations et le forfait STARTER."})
		return
	}
	if h.db == nil {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Base de données indisponible"})
		return
	}
	var in onboardingInput
	if !decodeAuthPayload(w, r, &in) {
		return
	}
	in.AccessToken = strings.TrimSpace(in.AccessToken)
	in.RefreshToken = strings.TrimSpace(in.RefreshToken)
	if in.AccessToken == "" || len(in.AccessToken) > 8192 || in.RefreshToken == "" || len(in.RefreshToken) > 4096 {
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Session d'inscription invalide ou expirée"})
		return
	}
	companyName, validCompany := cleanText(in.CompanyName, 2, 120)
	stationName, validStation := cleanText(in.StationName, 2, 120)
	commune, validCommune := cleanText(in.Commune, 2, 100)
	stationAddress, validAddress := cleanText(in.StationAddress, 0, 200)
	stationPhone, validPhone := cleanOptionalPhone(in.StationPhone)
	if !validCompany || !validStation || !validCommune || !validAddress || !validPhone {
		replyJSON(w, http.StatusBadRequest, map[string]string{"error": "Vérifiez les coordonnées de l'entreprise et de la première station"})
		return
	}

	// Vérifier le jeton d'accès sans consommer le refresh token : en cas d'échec
	// SQL, le formulaire peut être renvoyé sans invalider la session de confirmation.
	user, status, err := h.fetchSupabaseUser(r.Context(), in.AccessToken)
	if err != nil {
		replyJSON(w, http.StatusBadGateway, map[string]string{"error": "Service d'authentification temporairement indisponible"})
		return
	}
	if status != http.StatusOK || user.ID == "" {
		replyJSON(w, http.StatusUnauthorized, map[string]string{"error": "Session d'inscription invalide ou expirée"})
		return
	}
	if user.EmailConfirmedAt == "" && user.ConfirmedAt == "" {
		replyJSON(w, http.StatusForbidden, map[string]string{"error": "Confirmez d'abord votre adresse e-mail"})
		return
	}
	userID, err := uuid.Parse(user.ID)
	if err != nil {
		replyJSON(w, http.StatusUnauthorized, map[string]string{"error": "Identité Supabase invalide"})
		return
	}
	ownerEmail, validEmail := normalizeEmail(user.Email)
	if !validEmail {
		replyJSON(w, http.StatusUnauthorized, map[string]string{"error": "Adresse e-mail du compte invalide"})
		return
	}

	tx, err := h.db.BeginTx(r.Context(), nil)
	if err != nil {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Base de données indisponible"})
		return
	}
	defer tx.Rollback()

	// Serialize retries for the same confirmed account so two simultaneous
	// onboarding requests cannot create competing tenants.
	var lockedUserID string
	if err := tx.QueryRowContext(r.Context(), `SELECT id::text FROM auth.users WHERE id=$1 FOR UPDATE`, userID.String()).Scan(&lockedUserID); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			replyJSON(w, http.StatusUnauthorized, map[string]string{"error": "Compte Supabase introuvable"})
			return
		}
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Impossible de verrouiller le compte pour son rattachement"})
		return
	}

	var existingTenantID, existingStationID string
	err = tx.QueryRowContext(r.Context(), `
		SELECT tenant_id::text, COALESCE(station_id::text, station_ids[1]::text, '')
		FROM erp_memberships WHERE user_id=$1
		ORDER BY created_at DESC, tenant_id LIMIT 1`, userID.String()).Scan(&existingTenantID, &existingStationID)
	if err == nil {
		if err := tx.Commit(); err != nil {
			replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible de finaliser le rattachement du compte"})
			return
		}
		h.replyOnboardedSession(w, r, in.RefreshToken, userID.String(), existingTenantID, existingStationID)
		return
	}
	if !errors.Is(err, sql.ErrNoRows) {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Impossible de vérifier les rattachements du compte"})
		return
	}
	if role, _ := user.AppMetadata["erp_role"].(string); role != "" {
		replyJSON(w, http.StatusConflict, map[string]string{"error": "Ce compte possède déjà un rôle de plateforme"})
		return
	}

	var planExists bool
	if err := tx.QueryRowContext(r.Context(), `SELECT EXISTS(SELECT 1 FROM subscription_plans WHERE code='STARTER')`).Scan(&planExists); err != nil {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Catalogue des offres indisponible"})
		return
	}
	if !planExists {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Le forfait de démarrage n'est pas configuré. Contactez l'administrateur."})
		return
	}

	tenantID := uuid.NewString()
	stationID := uuid.NewString()
	slugPart := safeSlug(companyName)
	if slugPart == "" {
		slugPart = "entreprise"
	}
	slug := slugPart + "-" + strings.ReplaceAll(tenantID[:8], "-", "")
	stationCode := safeStationCode(stationName)
	if _, err := tx.ExecContext(r.Context(), `INSERT INTO tenants(id,name,slug,plan_code,status,owner_email) VALUES($1,$2,$3,'STARTER','ACTIVE',$4)`, tenantID, companyName, slug, ownerEmail); err != nil {
		replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible de créer l'entreprise"})
		return
	}
	if _, err := tx.ExecContext(r.Context(), `INSERT INTO stations(id,tenant_id,code,name,commune,address,is_active) VALUES($1,$2,$3,$4,$5,$6,true)`, stationID, tenantID, stationCode, stationName, commune, stationAddress); err != nil {
		replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible de créer la station"})
		return
	}
	if _, err := tx.ExecContext(r.Context(), `INSERT INTO erp_memberships(user_id,tenant_id,station_id,station_ids,role) VALUES($1,$2,NULL,'{}'::uuid[],'TENANT_ADMIN')`, userID.String(), tenantID); err != nil {
		replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible d'attribuer le rôle propriétaire"})
		return
	}

	fullName, validFullName := cleanText(in.FullName, 0, 120)
	if !validFullName || fullName == "" {
		fullName, _ = user.UserMetadata["full_name"].(string)
		if cleaned, valid := cleanText(fullName, 0, 120); valid {
			fullName = cleaned
		} else {
			fullName = ""
		}
	}
	if err := insertIfTableExists(r.Context(), tx, "user_profiles", `
		INSERT INTO user_profiles(auth_user_id,email,full_name) VALUES($1,$2,NULLIF($3,''))
		ON CONFLICT(auth_user_id) DO UPDATE SET email=EXCLUDED.email, full_name=COALESCE(NULLIF(EXCLUDED.full_name,''),user_profiles.full_name), updated_at=NOW()`, userID.String(), ownerEmail, fullName); err != nil {
		replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible de créer le profil du compte"})
		return
	}
	if err := insertIfTableExists(r.Context(), tx, "tenant_members", `
		INSERT INTO tenant_members(user_id,tenant_id,role,status) VALUES($1,$2,'OWNER','ACTIVE')
		ON CONFLICT(user_id,tenant_id) DO NOTHING`, userID.String(), tenantID); err != nil {
		replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible de rattacher le propriétaire à l'entreprise"})
		return
	}
	if err := insertIfTableExists(r.Context(), tx, "station_memberships", `
		INSERT INTO station_memberships(user_id,station_id,role,is_primary) VALUES($1,$2,'OWNER',true)
		ON CONFLICT(user_id,station_id) DO NOTHING`, userID.String(), stationID); err != nil {
		replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible de rattacher le propriétaire à la station"})
		return
	}
	if err := insertIfTableExists(r.Context(), tx, "station_settings", `
		INSERT INTO station_settings(station_id,phone) VALUES($1,NULLIF($2,''))
		ON CONFLICT(station_id) DO UPDATE SET phone=COALESCE(EXCLUDED.phone,station_settings.phone)`, stationID, stationPhone); err != nil {
		replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible d'initialiser les paramètres de station"})
		return
	}
	if err := tx.Commit(); err != nil {
		replyJSON(w, http.StatusInternalServerError, map[string]string{"error": "Impossible de finaliser la création de l'entreprise"})
		return
	}
	h.replyOnboardedSession(w, r, in.RefreshToken, userID.String(), tenantID, stationID)
}

func (h *AuthHandler) replyOnboardedSession(w http.ResponseWriter, r *http.Request, refreshToken, expectedUserID, tenantID, stationID string) {
	updated, status, err := h.exchangeRefreshToken(r.Context(), refreshToken)
	if err != nil || status != http.StatusOK {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Compte créé. Reconnectez-vous pour ouvrir votre espace."})
		return
	}
	if updated.User.ID != "" && updated.User.ID != expectedUserID {
		replyJSON(w, http.StatusUnauthorized, map[string]string{"error": "La session ne correspond pas au compte confirmé."})
		return
	}
	if h.verifier == nil {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Compte créé, mais le service de session n'est pas configuré."})
		return
	}
	claims, claimsErr := h.verifier.Verify(updated.AccessToken)
	if claimsErr != nil || claims.Subject != expectedUserID {
		replyJSON(w, http.StatusUnauthorized, map[string]string{"error": "La session ne correspond pas au compte confirmé."})
		return
	}
	session, err := h.loginSessionFromSupabase(updated)
	if err != nil {
		replyJSON(w, http.StatusServiceUnavailable, map[string]string{"error": "Compte créé, mais les rôles d'accès ne sont pas encore propagés. Reconnectez-vous dans quelques instants."})
		return
	}
	replyJSON(w, http.StatusCreated, onboardingResponse{OK: true, TenantID: tenantID, StationID: stationID, Session: session})
}

func (h *AuthHandler) exchangeRefreshToken(ctx context.Context, refreshToken string) (supabaseSession, int, error) {
	body, status, err := h.supabaseRequest(ctx, http.MethodPost, "/auth/v1/token?grant_type=refresh_token", map[string]string{"refresh_token": refreshToken}, "", false)
	if err != nil {
		return supabaseSession{}, 0, err
	}
	var session supabaseSession
	if err := json.Unmarshal(body, &session); err != nil && status >= 200 && status < 300 {
		return supabaseSession{}, status, err
	}
	return session, status, nil
}

func (h *AuthHandler) fetchSupabaseUser(ctx context.Context, accessToken string) (supabaseUser, int, error) {
	body, status, err := h.supabaseRequest(ctx, http.MethodGet, "/auth/v1/user", nil, accessToken, false)
	if err != nil {
		return supabaseUser{}, 0, err
	}
	var user supabaseUser
	if err := json.Unmarshal(body, &user); err != nil && status >= 200 && status < 300 {
		return supabaseUser{}, status, err
	}
	return user, status, nil
}

func (h *AuthHandler) loginSessionFromSupabase(session supabaseSession) (LoginResponse, error) {
	if h.verifier == nil || session.AccessToken == "" || session.RefreshToken == "" {
		return LoginResponse{}, errors.New("session Supabase incomplète")
	}
	id, err := h.verifier.Verify(session.AccessToken)
	if err != nil || (session.User.ID != "" && id.Subject != session.User.ID) {
		return LoginResponse{}, errors.New("session Supabase invalide")
	}
	if id.Role != "SUPERADMIN" && id.TenantID == "" {
		return LoginResponse{}, errors.New("entreprise non attribuée")
	}
	return LoginResponse{
		AccessToken:  session.AccessToken,
		RefreshToken: session.RefreshToken,
		ExpiresAt:    id.ExpiresAt,
		Email:        id.Email,
		TenantID:     id.TenantID,
		StationID:    id.StationID,
		ActorRole:    id.Role,
		Stations:     id.Stations,
	}, nil
}

func insertIfTableExists(ctx context.Context, tx *sql.Tx, table, query string, args ...any) error {
	var exists bool
	if err := tx.QueryRowContext(ctx, `SELECT to_regclass($1) IS NOT NULL`, "public."+table).Scan(&exists); err != nil {
		return err
	}
	if !exists {
		return nil
	}
	_, err := tx.ExecContext(ctx, query, args...)
	return err
}

func safeSlug(value string) string {
	var out strings.Builder
	lastDash := false
	for _, r := range strings.ToLower(value) {
		if unicode.IsLetter(r) || unicode.IsDigit(r) {
			out.WriteRune(r)
			lastDash = false
		} else if !lastDash && out.Len() > 0 {
			out.WriteByte('-')
			lastDash = true
		}
	}
	return strings.Trim(out.String(), "-")
}

func safeStationCode(value string) string {
	var out strings.Builder
	count := 0
	for _, r := range strings.ToUpper(value) {
		if (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			out.WriteRune(r)
			count++
			if count == 8 {
				break
			}
		}
	}
	if out.Len() == 0 {
		return "STATION"
	}
	return out.String()
}
