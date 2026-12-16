# Tableau de pilotage — WashFlow / IvoireWash ERP v2.0

| Phase | État | Vérification / portée |
| --- | --- | --- |
| Frontend & PWA | OK | `npm run lint`, `npm test` (17 tests) et `npm run build` ; PWA et impression navigateur 58/80 mm/PDF conservées. Avertissements Vite non bloquants (configuration native et taille du bundle). |
| SMS CI simulé | OK | Envoi automatique à `FINITION` et à la fin directe `EN_LAVAGE → PRET_A_ENCAISSER` ; une seule tentative automatique par ticket, renvoi manuel, journal, coût simulé et taux d’échec configurable. Opérateurs Orange, MTN, Moov et passerelle L’Africaine Mobile simulés ; aucun SMS réel. |
| Planning hebdomadaire | OK | Onglet `Plannings & Présences`, laveurs/chefs d’équipe, rotations, pointage, demandes et approbation de congés, export CSV et conservation des pointages lors d’une régénération. |
| Backend Go | OK localement | Go 1.22+ requis ; tests réussis avec Go 1.22.10 et 1.23.9 ; `go mod tidy` et `go test ./...` réussis. `go run ./cmd/server` démarré localement ; `/health` 200, `/ready` 503 sans secrets/DB. Aucun hébergement externe fourni. |
| Supabase PostgreSQL | Vérifié | Projet connecté `erpLav` / `slnebsvuynumpeflnlkd`, `eu-west-2`, PostgreSQL 17.12, services Auth/DB/REST sains. Migrations 001 à 005 visibles dans l’historique ; 22 tables métier, RLS SMS/planning, index SMS idempotent, trigger du grand livre et trigger des rattachements vérifiés par SQL. Aucun mot de passe PostgreSQL/secret JWT fourni au sandbox ; aucune connexion applicative à la DB distante revendiquée. |
| Auth / RBAC | Implémenté ; compte réel non testé | Node et Go vérifient les JWT signés HS256/RS256/ES256, expiration, audience et rôle ERP ; isolation entreprise/station, login/refresh/logout et suppression des profils démo en mode sécurisé. Les tests unitaires et HTTP locaux utilisent des signatures synthétiques ; aucun compte/secret réel fourni. Supabase Auth : e-mail activé, confirmation e-mail requise, rotation des refresh tokens active. |
| Architecture de persistance | À distinguer | L’interface complète actuelle est servie par Express et persiste ses opérations dans `.data/` (ignoré par Git) ; en mode sécurisé elle utilise un fichier séparé sans données de démonstration. Les endpoints Go SMS/planning utilisent PostgreSQL. L’interface n’est pas encore entièrement reliée au serveur Go ; le fichier Express n’est pas une sauvegarde Supabase. |
| Supervision / sauvegardes | Non activées | Aucun outil Supabase de sauvegarde/PITR ni hébergement/destination d’alerte fourni. Voir `backend-go/README.md` pour les contrôles `/health` et `/ready`, le monitoring et le PITR. |
| ESC/POS | Optionnel | Impression navigateur 58/80 mm et PDF déjà disponibles ; pont matériel USB/Bluetooth non connecté. |

## Variables & exploitation

- Frontend/Express : `AUTH_MODE=supabase`, `SUPABASE_URL`, `SUPABASE_ANON_KEY` ou `SUPABASE_PUBLISHABLE_KEY`, `SUPABASE_JWT_SECRET` pour HS256 ; `APP_URL` pour l’URL publique. `NODE_ENV=production` active automatiquement le mode sécurisé. `ERP_DATA_FILE` permet de choisir un fichier persistant hors Git ; ne pas l’utiliser comme substitut à PostgreSQL en production.
- Go : `SUPABASE_DB_URL`, `SUPABASE_URL` et/ou `SUPABASE_JWT_SECRET`, `PORT`, `CORS_ORIGINS`. Ne jamais envoyer les secrets dans le chat ; les configurer dans le gestionnaire de secrets de l’hébergement.
- Attribution des rôles : créer les utilisateurs dans Supabase Auth puis ajouter leur UUID à `erp_memberships`. Le trigger 005 synchronise les claims ; renouveler le token ou se reconnecter après l’attribution. Les IDs des entreprises/stations doivent correspondre aux UUID PostgreSQL. Les profils de démonstration ne fonctionnent pas en mode sécurisé.
