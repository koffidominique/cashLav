package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/ivoirewash/erp-backend/internal/auth"
	"github.com/ivoirewash/erp-backend/internal/handlers"
	"github.com/joho/godotenv"
	_ "github.com/lib/pq"
)

const JWKSURL = "https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth/.well-known/jwks.json"

func buildRouter(db *sql.DB) http.Handler {
	r := chi.NewRouter()
	r.Use(middleware.RequestID)
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	handler := handlers.NewFeatureHandler(db)
	authHandler := handlers.NewAuthHandler(db)

	r.Get("/health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok"})
	})

	r.Get("/api/health", func(w http.ResponseWriter, _ *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"status": "ok"})
	})

	r.Get("/ready", func(w http.ResponseWriter, req *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		if db == nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ready": false})
			return
		}
		ctx, cancel := context.WithTimeout(req.Context(), 3*time.Second)
		defer cancel()
		if err := db.PingContext(ctx); err != nil {
			w.WriteHeader(http.StatusServiceUnavailable)
			_ = json.NewEncoder(w).Encode(map[string]interface{}{"ready": false})
			return
		}
		_ = json.NewEncoder(w).Encode(map[string]interface{}{"ready": true})
	})

	r.Route("/api/v1/auth", func(authRouter chi.Router) {
		authHandler.RegisterRoutes(authRouter)
	})

	requireClient := func(next http.Handler) http.Handler {
		return http.HandlerFunc(func(w http.ResponseWriter, req *http.Request) {
			_, ok := auth.FromContext(req.Context())
			if !ok {
				http.Error(w, "Authentification requise", 401)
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

	r.Route("/api/v1/app", func(app chi.Router) {
		app.Use(requireClient)
		handler.RegisterRoutes(app)
	})

	r.Route("/api/v1/admin", func(admin chi.Router) {
		admin.Use(requireSuperAdmin)
		handler.RegisterAdminRoutes(admin)
	})

	return r
}

func main() {
	_ = godotenv.Load(".env")
	_ = godotenv.Load("../.env")
	var db *sql.DB
	if dsn := os.Getenv("DATABASE_URL"); dsn != "" {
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
	}
	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	server := &http.Server{Addr: ":" + port, Handler: buildRouter(db)}
	log.Printf("IvoireWash Go ERP API demarre sur :%s", port)
	log.Fatal(server.ListenAndServe())
}
