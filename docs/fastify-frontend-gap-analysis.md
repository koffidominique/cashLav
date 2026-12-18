# Correspondance frontend / Fastify

État de l'analyse statique du code, après stabilisation. Une route « présente » ne signifie pas que son contrat, sa persistance ou sa sécurité ont été validés de bout en bout. Sources : `src/lib/api/`, `src/features/auth/services/`, `src/hooks/useAnalyticsEvents.ts` et routes enregistrées dans `backend-node/src/app.ts`. Préfixe commun `/api/v1` omis ci-dessous.

## Fonctions prioritaires

| Appels frontend | État Fastify et écarts |
| --- | --- |
| GET `/auth/config`, POST `/auth/login`, `/auth/refresh`, `/auth/recover`, `/auth/password`, `/auth/logout`, GET `/auth/session` | Routes présentes ; fournisseurs externes non testés ici. Les échecs de connexion et renouvellement renvoient maintenant un statut HTTP d'erreur. La connexion et le renouvellement refusent désormais de créer une session si l'adhésion n'est pas trouvée ou si son stockage est indisponible. |
| POST `/auth/signup`, `/auth/onboarding` | Routes présentes : les jetons sont renvoyés en cas d'inscription immédiate ; `onboarding` crée une entreprise, une station et une adhésion transactionnellement. Le parcours complet navigateur est validé contre un mock Neon Auth local (HTTPS + JWKS) ; le fournisseur Neon Auth réel reste à valider. Le PIN est explicitement refusé. |
| GET `/app/workspace` | Route PostgreSQL sur le schéma 001 + 003 à 007, avec snapshot cohérent, stations autorisées et marqueur `access.redacted` pour les domaines masqués. Répond 503 si les métadonnées requises ne sont pas renseignées ; la fidélité tenant-wide est masquée si des stations ne sont pas autorisées. Validée sur PostgreSQL réel via le harness navigateur (`scripts/e2e/`) et le serveur Fastify local. |
| POST `/tickets` | Présent mais désactivé par défaut par `TICKETS_WRITES_ENABLED`. Le téléphone est conservé ; `washBayId` verrouille et affecte une baie libre de la station dans la transaction. Les consommables configurés sont verrouillés et déduits transactionnellement (006) ; un stock manquant ou insuffisant refuse l'affectation. La migration additive 005 ajoute la portée tenant aux forfaits historiques, sans rattacher automatiquement les anciens forfaits. Le frontend recharge ensuite `/app/workspace`, soumis aux restrictions et prérequis ci-dessus. |
| POST `/app/orders`, PATCH `/app/orders/:ticketId/status` | Création complète derrière `TICKETS_WRITES_ENABLED` : forfait, options de la station (refusées si inconnues ou hors station), plaque/modèle/client, baie et laveur facultatifs avec clé idempotente. Fidélité/CRM portés : entitlement `allowLoyaltyCRM` explicitement `false` → sans CRM ; `true` → fiche `customers_loyalty` créée/verrouillée à la commande et 10ᵉ lavage offert (remise sur le forfait) ; entitlement absent ou invalide → refus 409 `LOYALTY_UNAVAILABLE`. L’encaissement incrémente `wash_count`/`total_spent_fcfa` sur la fiche correspondante. PATCH de statut prend en charge EN_ATTENTE → EN_LAVAGE → FINITION → PRET_A_ENCAISSER, plus l’annulation `ANNULE` (motif facultatif, libère baie et laveur, refusée après paiement) avec verrouillage baie/laveur/stock. FINITION/PRET déclenchent un SMS simulé « véhicule prêt » une seule fois par ticket quand la passerelle est configurée et activée ; sinon la transition reste autorisée sans envoi. Snapshot ou indicateur de rechargement après commit. |
| POST `/app/cash/open`, `/payments`, `/refunds`, `/expenses`, `/washer-payouts`, `/close` | Les mutations renvoient leur résultat métier et, quand les droits et données le permettent, `{ workspace }`. Sinon elles confirment l'écriture avec `workspaceRefreshRequired` ; le frontend recharge et, en cas d'échec, masque les données périmées et avertit de ne pas répéter l'opération. L'ouverture exige un fond strictement positif et la clôture exige `countedCashFCFA` : contrats à aligner avec les cas autorisés côté produit. |
| GET `/app/cash/closures-history` | Route présente avec filtres et contrôle de portée ; contrat et requêtes PostgreSQL à vérifier en intégration réelle. |
| GET `/app/analytics/overview` | Route présente ; périmètre station contrôlé. La vue « ALL » des propriétaires est bornée aux stations autorisées par leur adhésion ; elle a été testée sur PGlite, pas sur PostgreSQL externe. Contrat et données réelles à confronter au frontend en intégration. |
| GET `/events` | **Absent** : le flux SSE utilisé par le frontend n'est pas enregistré dans Fastify. |

Fastify expose aussi GET `/stations/:stationId/snapshot`, qui n'est pas un substitut au workspace complet. Les routes de station, ticket et caisse vérifient maintenant la cohérence des portées chemin/corps/en-têtes pour les cas corrigés ; cela ne constitue pas un audit complet de toutes les autorisations.

## Autres appels frontend absents des routes Fastify enregistrées

Les services homonymes éventuellement présents dans `backend-node/src/modules/` ne suffisent pas : ils ne sont pas nécessairement branchés à une route, ni garantis persistants.

- Stations, baies et laveurs : POST `/app/stations`, POST `/app/washers`, PATCH `/app/washers/:id/status` et `/role`.
- Commandes de lavage : GET/POST `/app/wash-orders`, PATCH `/app/wash-orders/:id/status`.
- Catalogue et CRM : GET/POST `/app/vehicle-categories`, `/app/services`, `/app/customers`, `/app/vehicles`, et PATCH de leurs ressources `/:id`.
- Stock : POST `/app/inventory`, DELETE `/app/inventory/:id`, POST `/:id/restock`, POST `/:id/consume`, PATCH `/:id/threshold`.
- Planning : PUT `/app/planning/shifts`, POST `/app/planning/rotate`, POST `/app/planning/leaves`, PATCH `/app/planning/leaves/:id`.
- Paramètres : PATCH `/app/settings/company`, POST `/app/settings/bays`, PATCH `/app/settings/bays/:id`, PUT `/app/settings/tariffs`. (PUT `/app/sms/config` et POST `/app/sms/send` sont désormais enregistrées, sous `/api/v1/app/sms` et `/api/v1/sms`, avec persistance et simulation locales ; elles exigent `settings.sms`.)
- Membres et RBAC : GET/POST `/app/members`, PATCH `/app/members/:id`, GET/PUT `/app/members/:id/permissions`, GET `/app/permissions`, GET/POST `/app/roles`.
- Abonnement et support : GET `/app/subscription`, POST `/app/subscription/request-change`, DELETE `/app/subscription/requests/:id`, GET/POST `/app/support`.
- SuperAdmin : GET `/app/super-admin/overview`, GET `/tenants`, PATCH `/tenants/:id/status`, GET/POST `/plans`, PATCH `/plans/:id`, GET `/subscription-requests`, PATCH `/subscription-requests/:id` (chemins relatifs à `/app/super-admin`).

## Ordre de mise en conformité proposé

1. Base PostgreSQL de test isolée et migrations ; PGlite couvre des scénarios embarqués. Un job PostgreSQL 16 jetable est ajouté en CI et les tests réseau/concurrence ont réussi localement sur PostgreSQL 19 ; l'exécution sur GitHub et les tests de privilèges SQL restent à valider.
2. Valider les migrations et la création transactionnelle du tenant, de la première station et de l'adhésion sur PostgreSQL externe ; tester le parcours Neon Auth réel et définir la gestion du PIN.
3. Valider le workspace partiel et ses autorisations sur le schéma de production ; étendre progressivement les vues et actions accessibles sans masquer de données nécessaires.
4. ~~Compléter tickets/affectations et caisse, puis tester les flux complets en navigateur contre Fastify~~ — fait (`scripts/e2e/browser-journey.mjs`) ; avant bascule du trafic, restent le fournisseur Neon Auth réel, les droits SQL restreints et le schéma de production.
5. Porter les domaines restants, puis seulement retirer le serveur Express de démonstration.

## Contraintes de schéma identifiées

Les migrations historiques SQL et le schéma Drizzle ne décrivent pas les mêmes colonnes (par exemple `washers.full_name` contre `washers.name`, et les colonnes de caisse). Les migrations additives 004 à 009 ciblent une base basée sur 001 ; elles ne sont pas intégrées au journal Drizzle et ne doivent pas être appliquées à une base existante sans vérification des structures déjà présentes. Avant toute application en production, exécuter l’audit en lecture seule `npm run db:verify` (tables et colonnes du parcours complet, exit 1 si manque), réconcilier le schéma existant et valider les migrations ainsi que les tests de concurrence sur une base PostgreSQL isolée. L'onboarding renseigne désormais les métadonnées connues et initialise un abonnement depuis une politique opérateur configurée ; les données historiques restent à réconcilier.

### Prérequis du workspace et des consommables

Le workspace exige 003 à 007, les champs `tenants.slug`, `owner_email`, `stations.code`, `commune`, un abonnement avec période et plan correspondant, les droits explicites du plan (`subscription_plans.entitlements`, `updated_at`) et une configuration SMS persistée. Les articles doivent posséder un SKU ; les horaires et absences historiques doivent être complétés. La route refuse les données non réconciliées au lieu d'inventer des droits. Elle exige `workspace.view`, puis ne charge que les domaines individuellement autorisés. Les tableaux masqués sont des placeholders accompagnés de `access.redacted` ; `smsConfig` est null si masqué. L'interface bloque les vues et actions dont les dépendances sont masquées. Les données de fidélité tenant-wide sont masquées tant que toutes les stations du tenant ne sont pas autorisées. Pour éviter de restaurer des droits révoqués, le cache persistant des snapshots authentifiés est désactivé (perte de consultation hors ligne).

Pour chaque station et type utilisé par un forfait, configurer explicitement `station_consumables` avec un article de la même station, exprimé en litres. La migration 006 accroît la précision à 0,001 litre. Une affectation de baie avec stock insuffisant ou non configuré est refusée ; le ticket, la baie et le stock sont modifiés dans une même transaction, le rejeu idempotent ne déduit pas deux fois. Ne pas appliquer 006 sur une base existante sans audit des valeurs et unités historiques. Aucun de ces scripts n'a été appliqué à une base externe.

### Politique d'inscription

La migration 008 ajoute `onboarding_policy` sans y insérer de politique commerciale. Configurer un plan actif avec ses entitlements complets, sa date de mise à jour, puis le code du plan, le statut et la durée dans cette table avant toute inscription. L'onboarding crée transactionnellement slug, e-mail vérifié, code et commune de station, abonnement, SMS désactivé et permissions OWNER ; sans politique valide, il renvoie `ONBOARDING_POLICY_NOT_CONFIGURED` sans créer de tenant. Les données antérieures ne sont pas automatiquement modifiées.

Les scénarios réseau, leurs limites et la procédure locale sont décrits dans `docs/postgresql-integration.md`.

La création et les transitions tickets/baies sont testées sur PostgreSQL 19 local, y compris concurrence, stock, affectation de laveurs et libération des ressources. PATCH `/app/bays/:id` permet seulement LIBRE/MAINTENANCE pour une baie vide. L’encaissement refuse un ticket non prêt et un ticket annulé. Le parcours complet (options, fidélité/CRM, SMS simulés, annulation, encaissement CRM) est couvert par `tests/postgres-journey.test.ts`, les tests réseau, **et le parcours navigateur réel contre Fastify** (`scripts/e2e/browser-journey.mjs`, 17/17 étapes, exécutions répétées). Restent à valider : le schéma de production (audit `db:verify`, procédure de migration 009), le fournisseur Neon Auth réel et le job CI PostgreSQL 16.

Les transitions et la maintenance exigent `tickets.update` et le drapeau de mutations de tickets. Les SMS automatiques sont simulés localement et journalisés (aucun envoi réel) : une panne de passerelle ou un taux d’échec configuré ne bloque pas la transition. Les données historiques incohérentes (baie ou laveur) sont refusées et demandent une réconciliation.
