package main

import (
	"context"
	"database/sql"
	"fmt"
	"log"
	"os"
	"strings"

	_ "github.com/lib/pq"
)

func main() {
	dsn := os.Getenv("DATABASE_URL")
	if dsn == "" {
		dsn = "postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require"
	}

	db, err := sql.Open("postgres", dsn)
	if err != nil {
		log.Fatalf("Erreur connexion: %v", err)
	}
	defer db.Close()

	ctx := context.Background()
	if err := db.PingContext(ctx); err != nil {
		log.Fatalf("Ping échoué: %v", err)
	}

	fmt.Println("✅ Connexion Neon Postgres réussie")

	sqlBytes, err := os.ReadFile("migrations/001_init_schema.sql")
	if err != nil {
		log.Fatalf("Erreur lecture migration: %v", err)
	}

	sqlStr := string(sqlBytes)
	statements := strings.Split(sqlStr, ";")

	successCount := 0
	for i, stmt := range statements {
		stmt = strings.TrimSpace(stmt)
		if stmt == "" || strings.HasPrefix(stmt, "--") {
			continue
		}

		_, err := db.ExecContext(ctx, stmt)
		if err != nil {
			log.Printf("⚠️  Statement %d échoué (peut être normal si déjà existant): %v", i, err)
		} else {
			successCount++
		}
	}

	fmt.Printf("✅ Migration exécutée: %d statements traités\n", successCount)

	var count int
	if err := db.QueryRowContext(ctx, "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'").Scan(&count); err != nil {
		log.Fatalf("Erreur comptage tables: %v", err)
	}
	fmt.Printf("📊 Tables créées dans Neon: %d\n", count)

	rows, err := db.QueryContext(ctx, "SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name")
	if err != nil {
		log.Fatalf("Erreur liste tables: %v", err)
	}
	defer rows.Close()

	fmt.Println("\nListe des tables:")
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			continue
		}
		fmt.Printf("  - %s\n", name)
	}
}
