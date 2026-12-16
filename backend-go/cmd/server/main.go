package main

import (
	"context"
	"encoding/json"
	"log"
	"net/http"
	"os"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/go-chi/cors"
	"github.com/jackc/pgx/v5/pgxpool"
)

func main() {
	supabaseDSN := os.Getenv("SUPABASE_DB_URL")
	if supabaseDSN == "" {
		log.Println("SUPABASE_DB_URL non defini — demarrage en mode configuration requise")
	}

	var pool *pgxpool.Pool
	if supabaseDSN != "" {
		ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
		defer cancel()
		var err error
		pool, err = pgxpool.New(ctx, supabaseDSN)
		if err != nil {
			log.Fatalf("Erreur connexion Supabase PostgreSQL: %v", err)
		}
		defer pool.Close()
	}

	r := chi.NewRouter()
	r.Use(middleware.Logger)
	r.Use(middleware.Recoverer)
	r.Use(cors.Handler(cors.Options{
		AllowedOrigins: []string{"*"},
		AllowedMethods: []string{"GET", "POST", "PATCH", "DELETE", "OPTIONS"},
		AllowedHeaders: []string{"Accept", "Authorization", "Content-Type"},
	}))

	r.Get("/api/health", func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"status":   "ok",
			"engine":   "go-1.23",
			"database": pool != nil,
			"currency": "FCFA",
			"payment":  "CASH_ONLY",
		})
	})

	port := os.Getenv("PORT")
	if port == "" {
		port = "8080"
	}
	log.Printf("IvoireWash Go ERP API demarre sur :%s", port)
	log.Fatal(http.ListenAndServe(":"+port, r))
}
