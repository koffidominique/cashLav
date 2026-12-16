# Roadmap & TodoList — WashFlow / IvoireWash ERP v2.0

Feuille de route architecturale, métier et technique alignée sur le Master Prompt 2.0 et les 5 piliers non négociables.

## Les 5 Piliers Architecturaux

1. **Architecture financière irréversible (Grand Livre Immuable)**
   - Tous les flux financiers (fond initial, encaissements espèces, dépenses, remboursements espèces, écritures compensatoires) sont enregistrés dans un journal **append-only** (`cash_ledger_entries` / `cashLedger`).
   - Aucune suppression ou modification d'écriture validée n'est autorisée (protégé par trigger PostgreSQL dans `backend-go/supabase/migrations/002_multi_tenant_and_ledger.sql` et vérifié côté API Express).
   - Les remboursements créent exclusivement de nouvelles écritures compensatoires (`REFUND_OUT`) liées à l'écriture d'origine (`parentEntryId`) avec justification obligatoire, contrôle anti-sur-remboursement et `Idempotency-Key`.
   - Tous les montants en Francs CFA (`FCFA` / `XOF`) sont stockés et calculés en **entiers stricts** (aucun flottant).

2. **Séparation stricte Multi-Tenant & Multi-Stations**
   - Isolation par `tenantId` (entreprise) et `stationId` (site de lavage).
   - Chaque station conserve indépendamment ses baies, ses sessions de caisse, son grand livre, ses équipes de laveurs, ses stocks (`quantityMilli`) et ses commandes.
   - L'entreprise modèle `Lagunes Auto Clean CI` exploite **5 stations à Abidjan** (Cocody, Marcory, Plateau, Yopougon, Koumassi) avec comparatif inter-stations en temps réel, isolée d'un second tenant (`Baoulé Express Wash` à Bouaké).

3. **Analytique autoritative fondée sur les événements réels**
   - Zéro calcul financier approximatif dans le navigateur.
   - `GET /api/v1/analytics/overview` agrège à la demande les tickets encaissés, les écritures du grand livre immuable et les consommations de produits.
   - Diffusion temps réel via **Server-Sent Events (SSE)** sur `GET /api/v1/events` filtrée par `tenantId`.

4. **PWA réellement exploitable & Résilience hors-ligne**
   - Verrouillage strict hors-ligne (`useOnlineStatus` + garde dans `src/lib/api.ts`) : en l'absence de réseau, toute écriture financière ou création de commande est bloquée explicitement afin d'éviter tout faux reçu ou doublon.
   - Clés d'idempotence (`Idempotency-Key`) obligatoires sur toutes les mutations critiques.

5. **Architecture SaaS commercialisable (Entitlements centralisés)**
   - Catalogue centralisé de plans (`STARTER`, `BUSINESS`, `ENTERPRISE`) stockant leurs limites (`maxStations`, `maxUsers`, `allowCrossStationAnalytics`, `allowInventoryModule`, `allowLoyaltyCRM`, `allowCompensatingRefunds`, `monthlyPriceFCFA`) en configuration persistante.
   - Portail **SuperAdmin** dédié permettant de modifier les offres à chaud, gérer les entreprises clientes (création, changement de plan, suspension, réactivation), enregistrer les paiements manuels d'abonnement et consulter le journal d'audit.

---

## TodoList Complète d'Implémentation & Mise en Production

### A. Déjà implémenté et vérifié dans l'application
- [x] **Design System, Framer Motion & Surélévation** : installation de `framer-motion`, transitions `AnimatePresence` entre vues et modales, indicateurs `layoutId`, ombres multi-couches prononcées et reflets de bordure (`.erp-surface`, `.erp-modal`, `.erp-cta-*`), hover lift + scale, respect de `prefers-reduced-motion`.
- [x] **Caisse Espèces Irréversible** : grand livre append-only, calcul entier FCFA, remboursements compensatoires avec motif, clôture Z par billetage CFA (10 000 à pièces).
- [x] **Multi-Tenant & 5 Stations Abidjan** : sélecteur de station/entreprise, création de station plafonnée par le plan, comparatif inter-stations.
- [x] **Analytique & Graphique Recharts Temps Réel** : recalcul serveur (`GET /api/v1/analytics/overview`), évolution journalière détaillée du CA en FCFA via Recharts (`DailyRevenueChart`) et synchronisation instantanée SSE (`GET /api/v1/events`).
- [x] **Reçus de Lavage & Tickets de Caisse (Thermique / PDF)** : aperçu interactif, impression isolée (`80mm`, `58mm`, `A4`) et téléchargement binaire PDF (`jsPDF`) pour les reçus clients, tickets de prise en charge et tickets de clôture Z.
- [x] **PWA Sécurisée Hors-Ligne** : manifest, icônes, service worker, blocage strict des mutations financières et commandes sans réseau + `Idempotency-Key`.
- [x] **Portail SuperAdmin SaaS** : gestion des offres, limites dynamiques sans redéploiement, suspension de tenants, paiements manuels et journal d'audit.
- [x] **Tests Anti-Régression** : suite automatisée (`npm test`, 17 tests) couvrant les 5 piliers, SMS, planning et JWT.
- [x] **SMS simulé Côte d’Ivoire** : déclenchement à `FINITION` ou fin directe, journal idempotent, renvoi manuel et configuration opérateur.
- [x] **Planning hebdomadaire** : laveurs/chefs d’équipe, rotations, pointage, congés/permissions et export CSV.
- [x] **Backend Go 1.22+** : `go test ./...` réussi avec Go 1.22.10 et 1.23.9 ; routes SMS/planning PostgreSQL et JWT.

### B. Reste à exécuter lors du déploiement sur votre infrastructure cible (Hors Sandbox)
- [ ] **Déploiement Backend Go (`backend-go/`)** : tests et démarrage local `go run ./cmd/server` validés ; hébergement externe et secrets non fournis.
- [x] **Provisionnement Supabase PostgreSQL** : projet `erpLav`, migrations 001–005 appliquées et vérifiées, 22 tables métier et RLS. `SUPABASE_DB_URL` et `SUPABASE_JWT_SECRET` restent à renseigner dans les secrets de l’hébergement cible.
- [x] **Authentification JWT / Supabase Auth réelle** : implémentée côté Node et Go, profils démo réservés au mode démo. Les vrais comptes/rôles doivent être rattachés via `erp_memberships` ; aucun compte réel n’a été testé.
- [ ] **Pont ESC/POS Matériel Direct (Optionnel)** : connecter une imprimante thermique Bluetooth/USB directe (en complément de l'impression thermique 58mm/80mm et export PDF déjà intégrés).
- [ ] **Monitoring & Sauvegardes** : sauvegardes quotidiennes/PITR et alertes `/health`/`/ready` non activées ; destination d’alerte et hébergement non fournis.

Détails et limites de persistance Express/Go : `docs/implementation_status.md` et `backend-go/README.md`.
