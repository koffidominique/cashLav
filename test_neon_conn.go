package main

import (
	"database/sql"
	"fmt"
	"log"

	_ "github.com/lib/pq"
)

func main() {
	dsn := "postgresql://neondb_owner:npg_D2rxp4UHwneE@ep-plain-smoke-bjr1jngt-pooler.c-3.eu-west-2.aws.neon.tech/neondb?sslmode=require"
	db, err := sql.Open("postgres", dsn)
	if err != nil {
		log.Fatalf("Erreur connexion: %v", err)
	}
	defer db.Close()

	if err := db.Ping(); err != nil {
		log.Fatalf("Ping échoué: %v", err)
	}

	fmt.Println("✅ Connexion Neon Postgres réussie!")

	var version string
	if err := db.QueryRow("SELECT version()").Scan(&version); err != nil {
		log.Fatalf("Erreur version: %v", err)
	}
	fmt.Printf("PostgreSQL: %s\n", version[:50])

	var count int
	if err := db.QueryRow("SELECT COUNT(*) FROM information_schema.tables WHERE table_schema='public'").Scan(&count); err != nil {
		log.Fatalf("Erreur tables: %v", err)
	}
	fmt.Printf("Tables dans la base: %d\n", count)

	rows, err := db.Query("SELECT table_name FROM information_schema.tables WHERE table_schema='public' ORDER BY table_name")
	if err != nil {
		log.Fatalf("Erreur liste tables: %v", err)
	}
	defer rows.Close()

	fmt.Println("\nListe des tables:")
	for rows.Next() {
		var name string
		if err := rows.Scan(&name); err != nil {
			log.Printf("Erreur scan: %v", err)
			continue
		}
		fmt.Printf("  - %s\n", name)
	}
}
