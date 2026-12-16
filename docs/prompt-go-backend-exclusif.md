# Prompt — Go comme backend exclusif de ServLavAuto

> **Utilisation** : copier le bloc ci-dessous dans une session d'agent (ou le donner à l'agent
> en début de tâche). Il est autonome : l'agent n'a pas besoin du contexte des sessions
> précédentes pour rester fidèle à l'objectif.

---

## Prompt à copier

Tu travailles sur le dépôt **ServLavAuto** (ERP multi-tenant de stations de lavage, frontend React/Vite + backend Go + base Supabase). Ta mission est portée par un objectif unique et **non négociable** :

> **Le backend applicatif doit être exclusivement en Go (`backend-go/`). Tout script ou
> serveur backend non écrit en Go doit être porté en Go (si sa logique doit survivre) puis
> supprimé du dépôt.**

### Règles de fidélité (à relire avant chaque étape)

1. **Définition « backend »** : tout code qui sert l'API `/api/v1`, exécute la logique métier
   (tickets, caisse, stock, planning, SMS, RBAC, CRM, abonnements, admin) ou persiste l'état
   applicatif. Si un fichier TS/JS/Python/bash fait l'une de ces choses → porter en Go, puis
   supprimer.
2. **Le contrat HTTP `/api/v1` est inchangé** : routes, verbes, shapes JSON, sémantique métier,
   codes d'erreur. Sources de vérité du contrat : `docs/API_SURFACE.md`, `docs/ARCHITECTURE.md`
   et les appels de `src/lib/api.ts`. En cas d'écart entre le Go et le contrat, **c'est le Go
   qui s'aligne** — jamais l'inverse.
3. **La base Supabase reste la source de vérité des données** (project `slnebsvuynumpeflnlkd`).
   Tout changement de schéma = migration SQL dans `backend-go/supabase/migrations/` (+ fichier
   versionné), appliquée via le connecteur Supabase. Pas d'édition directe de la DB.
4. **Ne rien casser** : clés localStorage `ivoirewash_*`, branding WashPilot (appName/appLogo),
   build Vite, tests frontend, proxy Vite→API (:8080).
5. **Pas de backend de secours** : l'objectif est exclusif. Ne conserve aucun mini-serveur
   Node/TS « au cas où ».

### Inventaire de départ (état du dépôt au 2026-12-16)

**À PORTER PUIS SUPPRIMER :**

| Cible | Rôle actuel | Sort |
|---|---|---|
| `server/dev-api.ts` + dossier `server/` | Serveur de démo Node/tsx (~2 200 L) implémentant TOUT `/api/v1` sur `.data/` | Portage Go (souvent déjà fait) puis **suppression** |
| `src/server/store.ts` | État initial, transitions de tickets, fidélité, ledger, commissions | Portage Go puis suppression |
| `src/server/planning.ts` | Rotation hebdo, congés, fenêtres de shift | Portage Go puis suppression |
| `src/server/smsGateway.ts` | Rendu SMS prêt véhicule, détection opérateur CI, dispatch simulé | Portage Go puis suppression |
| `src/server/analytics.ts` | Agrégations analytics | Portage Go puis suppression |
| `src/server/auth.ts` | Sessions/rôles (socle de tests) | Portage Go puis suppression |
| `tests/*.test.ts` métier | Tests de la logique ci-dessus (store, planning, SMS, analytics) | **Équivalents Go** (`go test`), puis suppression des doublons TS |
| script npm `demo:api`, mentions `tsx server/…`, artefacts `.data/` | Story d'exécution Node | Suppression |

**À GARDER (non concernés) :**
- `backend-go/` — le backend (seule implémentation autorisée).
- `src/lib/**`, `src/types/erp.ts`, composants React — client frontend (inchangés sauf appels
  orphelins).
- Tests frontend purs (`receiptExport`, dock vertical, shapes de `api.ts` avec mocks).
- `scripts/backup_db.sh`, `scripts/monitor.sh` — scripts d'ops shell, non applicatifs
  (vérifier qu'ils n'embarquent aucune logique métier ; sinon porter la logique en Go).
- Migrations SQL, docs (à **mettre à jour**, pas à supprimer).

### Logique métier à ne pas perdre (vérifier l'équivalent Go AVANT toute suppression)

- Transitions de statut ticket : `EN_ATTENTE→{EN_LAVAGE,ANNULE}`, `EN_LAVAGE→{FINITION,PRET_A_ENCAISSER,ANNULE}`, `FINITION→{PRET_A_ENCAISSER,ANNULE}`, `PRET_A_ENCAISSER→{PAYE_ESPECES,ANNULE}`, terminal `PAYE|ANNULE`.
- **Fidélité** : `isLoyaltyFree = washCount>0 && washCount%10===9` (10ᵉ lavage offert, options facturées) ; incrément au paiement.
- **Caisse irréversible** : ledger `OPENING_FLOAT|PAYMENT_IN|REFUND_OUT(parentEntryId, plafonné)|EXPENSE_OUT` ; recalcul de session par le ledger ; paiement exige `PRET_A_ENCAISSER` + session ouverte ; 409 si ouverture quand déjà ouverte ; clôture Z (écart `variance`).
- **Commissions** : `round(total × commissionRatePercent / 100)`.
- **Stock** : déduction ml `shampooMl/waxMl/rimCleanerMl` des packages (`SHAMPOO/WAX/RIM`) ; garde 409 sur suppression d'article consommé.
- **Tickets** : numérotation `WF-N` ; `extraOptions` = noms[] ; paiement met à jour ledger+session+stock+fidélité.
- **Idempotence** : header `Idempotency-Key` (rejeu du même résultat).
- **SMS CI** : `renderVehicleReadySms`, dispatch simulé `ORANGE_CI_SMS|MOOV_CI_SMS|MTN_CI_SMS|AUTO_DETECT`, statuts `DELIVERED|DELIVRD`, triggers `AUTO_VEHICLE_READY|MANUAL_RESEND|GATEWAY_TEST`, journal `SmsMessageLog` complet.
- **Planning** : rotation `MATIN_SOIR_ALTERNE|EQUIPE_CONTINU`, application des congés approuvés (`applyLeaveToWeeklyShifts`), fenêtres de shift, `getMondayISO`, présence simulée (`PLANIFIE|PRESENT|EN_RETARD|ABSENT|CONGE`).
- **RBAC** : 14 permissions (`cash.open/payment/refund/expense/close`, `order.create/status`, `washer.manage`, `inventory.manage`, `settings.manage`, `planning.manage`, `members.manage`, `sms.manage`, `catalog.manage`).
- **Analytics** : overview par station autorisée ; closures ; CRM (customers/vehicles/wash-orders) ; abonnements ; support ; superadmin (3 plans, tenants, payments, audit).
- **Marque blanche** : `PATCH /app/settings/company` accepte `appName/appLogo` (chaîne vide = marque standard WashPilot).
- **`POST /app/reset-demo`** : si route purement démo sans sens en Go/DB → implémenter (TRUNCATE+seed SQL) OU la retirer du contrat **et** de l'appel frontend, décision tracée dans le commit.

Si une capacité ci-dessus n'existe pas en Go : **l'implémenter** avant toute suppression (ou
décision explicite de la retirer du contrat, tracée — jamais une perte silencieuse).

### Ordre d'exécution

1. **Cartographier le contrat** : lister toutes les routes consommées par `src/lib/api.ts` et
   construire un tableau de couverture route par route vs les handlers Go
   (`backend-go/internal/handlers/*.go`).
2. **Comparer la sémantique** Go vs `server/dev-api.ts` + `src/server/*` (pièges connus :
   idempotence, recalcul ledger, fidélité `%10===9`, plafond refund, garde 409, session de
   caisse déjà ouverte).
3. **Porter les manques en Go** + **tests Go** équivalents aux tests TS qui vont disparaître
   (planning, SMS, store/analytics) — `backend-go/internal/handlers/features_test.go` existe déjà.
4. **Valider Go** : `go build ./... && go vet ./... && go test ./...`.
5. **Supprimer** : `server/`, `src/server/`, les tests TS métier redondants, le script
   `demo:api`, les artefacts `.data/`.
6. **Mettre à jour** : `package.json` (scripts), `README.md`, `docs/INSTRUCTIONS.md`,
   `docs/ARCHITECTURE.md`, `docs/API_SURFACE.md` (story d'exécution = **Go uniquement** :
   `go run ./backend-go/cmd/server`, variables d'env `PORT`, `DATABASE_URL`, …). Le proxy Vite
   (:5173 → :8080) reste tel quel.
7. **Acceptation** (checklist ci-dessous), puis commit + push sur la branche courante.

### Contrainte d'exécution (environnement sandbox)

`go` n'est **pas** installé dans la sandbox (réseau limité à github.com/npmjs/pypi). Dans
l'ordre : (a) vérifier `go version` ; (b) si absent, **valider structurellement** (couverture
route par route, revue de la sémantique métier, équilibre/imports des fichiers Go) et écrire
explicitement dans le compte rendu que `go build/vet/test` devra tourner dès que la toolchain
est disponible — **ne jamais prétendre que les tests Go ont tourné s'ils ne l'ont pas été**.
`npm run lint`, `npm run build` et `npm test` (frontend) doivent rester verts.

### Critères d'acceptation

- [ ] `grep -ri "dev-api\|demo:api\|src/server\|tsx server" --exclude-dir=.git .` → aucune
      référence active (les docs d'audit historiques peuvent rester si étiquetées comme historiques).
- [ ] `server/` et `src/server/` n'existent plus.
- [ ] `package.json` sans `demo:api` ; `npm run lint && npm run build` verts ; `npm test` =
      tests frontend uniquement (les tests métier vivent en Go).
- [ ] Tableau de couverture : 100 % des routes de `src/lib/api.ts` servies par `backend-go`.
- [ ] `go build ./... && go test ./...` verts quand la toolchain est dispo, avec équivalents
      Go des tests métier supprimés.
- [ ] Scénario fumée identique au smoke Node, exécuté contre le binaire Go : login → commande
      → transitions + SMS → encaissement (ledger, session, stock, fidélité) → clôture Z.
- [ ] Docs d'exécution à jour : lancer le backend = Go uniquement.

### Ce qu'il ne faut PAS faire

- Ne pas modifier le contrat pour « simplifier » le Go.
- Ne pas garder un serveur Node de secours (même minimal).
- Ne pas supprimer une fonctionnalité métier parce qu'elle est longue à porter, sans décision
  explicite et tracée.
- Ne pas toucher aux clés localStorage `ivoirewash_*` ni au branding WashPilot.
- Ne pas éditer la base hors migration.
- Ne pas changer de branche ; travailler, committer et pousser sur la branche courante.
