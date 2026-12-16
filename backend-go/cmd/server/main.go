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
	_ "github.com/lib/pq"
)

func buildRouter(db *sql.DB, verifier *auth.Verifier) http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	origins := strings.Split(os.Getenv("CORS_ORIGINS"), ",")
	if len(origins) == 1 && strings.TrimSpace(origins[0]) == "" {
		origins = []string{"*"}
	}
	r.Use(cors.Handler(cors.Options{AllowedOrigins: origins, AllowedMethods: []string{"GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"}, AllowedHeaders: []string{"Accept", "Authorization", "Content-Type", "Idempotency-Key", "X-Tenant-Id", "X-Station-Id"}}))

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
	server := &http.Server{Addr: ":" + port, Handler: buildRouter(db, auth.NewVerifier(os.Getenv("SUPABASE_URL"), os.Getenv("SUPABASE_JWT_SECRET"))), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 15 * time.Second, WriteTimeout: 30 * time.Second, IdleTimeout: 60 * time.Second}
	log.Printf("IvoireWash Go ERP API démarre sur :%s", port)
	log.Fatal(server.ListenAndServe())
}
