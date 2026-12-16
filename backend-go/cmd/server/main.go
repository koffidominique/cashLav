package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"runtime"
	"strings"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/ivoirewash/erp-backend/internal/auth"
	"github.com/ivoirewash/erp-backend/internal/handlers"
	"github.com/joho/godotenv"
	_ "github.com/lib/pq"
)

func buildRouter(db *sql.DB, verifier *auth.Verifier) http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	origins := strings.Split(strings.TrimSpace(os.Getenv("CORS_ORIGINS")), ",")
	filtered := origins[:0]
	for _, o := range origins {
		if o = strings.TrimSpace(o); o != "" && o != "*" {
			filtered = append(filtered, o)
		}
	}
	if len(filtered) == 0 {
		filtered = []string{"http://localhost:3000", "http://localhost:5173", "http://127.0.0.1:5173"}
		log.Println("CORS_ORIGINS non défini : origines de développement par défaut uniquement")
	}
	r.Use(cors.Handler(cors.Options{AllowedOrigins: filtered, AllowedMethods: []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}, AllowedHeaders: []string{"Accept", "Authorization", "Content-Type", "Idempotency-Key", "X-Tenant-Id", "X-Station-Id"}, AllowCredentials: false}))

	health := func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{"status": "ok", "engine": runtime.Version(), "currency": "FCFA", "payment": "CASH_ONLY"})
	}
	r.Get("/health", health)
	r.Get("/api/health", health)
	r.Get("/ready", func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if verifier.URL == "" && verifier.Secret == "" {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]any{"ready": false, "auth": "not_configured"})
			return
		}
		if db == nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]any{"ready": false, "database": "not_configured"})
			return
		}
		ctx, cancel := context.WithTimeout(req.Context(), 3*time.Second)
		defer cancel()
		if err := db.PingContext(ctx); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]any{"ready": false, "database": "unavailable"})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]any{"ready": true, "database": "ok", "auth": "supabase"})
	})

	authMode := strings.ToLower(strings.TrimSpace(os.Getenv("AUTH_MODE")))
	if strings.EqualFold(strings.TrimSpace(os.Getenv("NODE_ENV")), "production") || authMode != "supabase" {
		// Demo mode is disabled so a missing Auth/database configuration fails closed.
		authMode = "supabase"
	}
	authHandler := auth.NewAuthHandlerWithConfig(
		verifier,
		os.Getenv("SUPABASE_URL"),
		os.Getenv("SUPABASE_ANON_KEY"),
		db,
		authMode,
		os.Getenv("SUPABASE_AUTH_REDIRECT_URL"),
	)
	r.Route("/api/v1/auth", func(auth chi.Router) {
		auth.Post("/login", authHandler.Login)
		auth.Post("/refresh", authHandler.Refresh)
		auth.Post("/logout", authHandler.Logout)
		auth.Get("/session", authHandler.Session)
		auth.Get("/config", authHandler.Config)
		auth.Post("/signup", authHandler.SignUp)
		auth.Post("/recover", authHandler.RecoverPassword)
		auth.Post("/password", authHandler.UpdatePassword)
		auth.Post("/onboarding", authHandler.Onboard)
	})

	requireClient := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			id, ok := auth.FromContext(req.Context())
			if !ok {
				http.Error(w, "Authentification requise", 401)
				return
			}
			if id.Role == "SUPERADMIN" {
				http.Error(w, "Accès reserve aux comptes clients", 403)
				return
			}
			if id.TenantID == "" {
				http.Error(w, "Entreprise non attribuée", 403)
				return
			}
			next.ServeHTTP(w, req)
		})
	}

	requireSuperAdmin := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			id, ok := auth.FromContext(req.Context())
			if !ok {
				http.Error(w, "Authentification requise", 401)
				return
			}
			if id.Role != "SUPERADMIN" {
				http.Error(w, "Accès reserve au SuperAdmin", 403)
				return
			}
			next.ServeHTTP(w, req)
		})
	}

	features := handlers.NewFeatureHandler(db)

	r.Route("/api/v1/app", func(app chi.Router) {
		app.Use(verifier.Middleware)
		app.Use(requireClient)
		features.RegisterRoutes(app)
	})

	r.Route("/api/v1/admin", func(admin chi.Router) {
		admin.Use(verifier.Middleware)
		admin.Use(requireSuperAdmin)
		features.RegisterAdminRoutes(admin)
	})

	return r
}

func replyJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func main() {
	_ = godotenv.Load(".env")
	_ = godotenv.Load("../.env")
	log.Printf("ENV SUPABASE_URL: %q", os.Getenv("SUPABASE_URL"))
	log.Printf("ENV SUPABASE_ANON_KEY: %q", os.Getenv("SUPABASE_ANON_KEY")[:20]+"...")
	log.Printf("ENV SUPABASE_AUTH_REDIRECT_URL: %q", os.Getenv("SUPABASE_AUTH_REDIRECT_URL"))
	var db *sql.DB
	if dsn := os.Getenv("SUPABASE_DB_URL"); dsn != "" {
		var err error
		db, err = sql.Open("postgres", dsn)
		if err != nil {
			log.Fatalf("Erreur configuration PostgreSQL: %v", err)
		}
		db.SetMaxOpenConns(10)
		db.SetMaxIdleConns(2)
		db.SetConnMaxLifetime(30 * time.Minute)
		defer db.Close()
		ctx, cancel := context.WithTimeout(context.Background(), 5*time.Second)
		if err := db.PingContext(ctx); err != nil {
			log.Printf("PostgreSQL indisponible au démarrage: %v", err)
		}
		cancel()
	} else {
		log.Println("SUPABASE_DB_URL non défini : /health reste disponible, /ready renvoie 503")
	}
	if os.Getenv("SUPABASE_URL") == "" && os.Getenv("SUPABASE_JWT_SECRET") == "" {
		log.Println("Authentification JWT non configurée : les API protégées refusent les requêtes")
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	// Garde-fou production : refuse de demarrer avec un role BYPASSRLS
	// (postgres / service_role) qui contournent les politiques RLS. En production,
	// SUPABASE_DB_URL doit utiliser le role erp_api (NOBYPASSRLS, migration 008).
	if strings.EqualFold(strings.TrimSpace(os.Getenv("NODE_ENV")), "production") {
		if user := dbUserFromDSN(os.Getenv("SUPABASE_DB_URL")); user == "postgres" || user == "service_role" {
			log.Fatalf("Refus de demarrage en production: SUPABASE_DB_URL utilise le role %s (BYPASSRLS). Utiliser le role erp_api (NOBYPASSRLS).", user)
		}
	}
	server := &http.Server{Addr: ":" + port, Handler: buildRouter(db, auth.NewVerifier(os.Getenv("SUPABASE_URL"), os.Getenv("SUPABASE_JWT_SECRET"), db)), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	log.Printf("IvoireWash Go ERP API demarre sur :%s", port)
	log.Fatal(server.ListenAndServe())
}

// dbUserFromDSN extrait le nom d'utilisateur d'une DSN PostgreSQL
// (postgresql://user:password@host:port/dbname?... ou user=... ). Retourne
// une chaine vide quand aucun utilisateur n'est identifiable.
func dbUserFromDSN(dsn string) string {
	dsn = strings.TrimSpace(dsn)
	if dsn == "" {
		return ""
	}
	if strings.HasPrefix(dsn, "postgresql://") || strings.HasPrefix(dsn, "postgres://") {
		rest := dsn
		for _, p := range []string{"postgresql://", "postgres://"} {
			if strings.HasPrefix(rest, p) {
				rest = strings.TrimPrefix(rest, p)
				break
			}
		}
		rest = strings.SplitN(rest, "@", 2)[0]
		user := strings.SplitN(rest, ":", 2)[0]
		return strings.ToLower(strings.TrimSpace(user))
	}
	// Forme libpq key=value : user=postgres ...
	for _, kv := range strings.Fields(dsn) {
		if strings.HasPrefix(strings.ToLower(kv), "user=") {
			return strings.ToLower(strings.TrimPrefix(kv, "user="))
		}
	}
	return ""
}
