# IvoireWash ERP — Backend Golang & Supabase

Architecture métier complète en **Go 1.23** (`chi` + `pgx/v5`) connectée à **Supabase PostgreSQL**.

## Démarrage local

```bash
export SUPABASE_DB_URL="postgresql://postgres:<PASSWORD>@db.<PROJECT>.supabase.co:5432/postgres"
psql "$SUPABASE_DB_URL" -f supabase/migrations/001_init.sql
go mod tidy
go run ./cmd/server
```

## Règles métier implémentées
- **Paiement exclusif en espèces (FCFA)** : calcul de monnaie, fond de caisse, sorties d'espèces et clôture Z avec écart de caisse.
- **Machine à états stricte** : `EN_ATTENTE` → `EN_LAVAGE` → `FINITION` → `PRET_A_ENCAISSER` → `PAYE_ESPECES`.
- **Fidélité automatique** : 10e lavage offert par plaque d'immatriculation.
- **Déduction de stock & commissions** : calcul automatique des commissions laveurs et déduction des consommables.
