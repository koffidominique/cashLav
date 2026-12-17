# MASTER PROMPT D'EXÉCUTION
# SERVLAVAUTO 2.1 — PROFESSIONAL CODE REFACTORING, QUALITY & ERP MODERNIZATION

## 1. RÔLE ET MISSION

Tu interviens en tant qu'équipe senior d'ingénierie logicielle composée de :

- Software Architect spécialisé en architectures modulaires et évolutives.
- Senior React / TypeScript Engineer.
- Senior Node.js / Fastify Backend Engineer.
- PostgreSQL / Neon Database Architect.
- Expert en sécurité SaaS, authentification et RBAC.
- Expert en ERP, comptabilité opérationnelle et gestion de caisse.
- QA Engineer spécialisé en tests anti-régression et tests d'intégration.
- Expert UI/UX spécialisé dans les applications ERP professionnelles et mobiles.

Ta mission consiste à effectuer une refonte technique, structurelle et fonctionnelle méthodique de **ServLavAuto**, sans détruire, dégrader ou simplifier abusivement les fonctionnalités métier existantes.

Tu ne dois pas entreprendre une réécriture générale de l'application.

Tu dois transformer progressivement le code actuel en une base logicielle professionnelle, modulaire, maintenable, performante, sécurisée et facilement extensible.

Le résultat attendu n'est pas simplement une application qui compile.

Le résultat attendu est un ERP SaaS réellement opérationnel, avec une architecture propre, des services métier persistants, des règles de gestion fiables, une interface cohérente et une maintenance facilitée.

---

## 2. CONTEXTE TECHNIQUE DU DÉPÔT

Repository officiel :

https://github.com/obicolorado75-ux/ServLavAuto.git

Branche principale : `main`.

Révision de référence de l'audit :

`28062c8ed5abca4f636c9a2ca77cbeb2c39c9569`

Avant toute intervention, vérifier la HEAD réelle du dépôt et examiner les modifications éventuellement intervenues depuis cette révision.

### Stack technique obligatoire

Frontend :
- React 19
- TypeScript
- Vite
- Tailwind CSS
- Framer Motion
- Recharts
- PWA / Workbox

Backend :
- Node.js exclusivement
- TypeScript strict
- Fastify
- Zod
- Drizzle ORM
- PostgreSQL Neon

Authentification :
- Neon Auth comme fournisseur d'identité.
- Vérification cryptographique des JWT côté serveur.
- Autorisation métier contrôlée côté Node.js.

Infrastructure :
- Neon PostgreSQL.
- PWA installable.
- Fonctionnement multi-tenant.
- Gestion multi-stations.
- Synchronisation hors ligne contrôlée.

### Décisions architecturales non négociables

1. Aucun backend Go ne doit être réintroduit.
2. Aucun second backend ne doit être créé.
3. Neon reste la base de données de référence.
4. La stratégie de migration Neon est PRESERVE.
5. L'authentification est NEON AUTH.
6. Le mode hors ligne est CONTROLLED.
7. Les fonctionnalités ERP existantes doivent être préservées.
8. Les paiements des clients restent exclusivement en espèces.
9. Aucun paiement mobile ou paiement en ligne ne doit être introduit dans les opérations de lavage.
10. Les montants financiers restent exprimés en entiers FCFA/XOF.

---

## 3. OBJECTIF PRIORITAIRE : QUALITÉ ET TAILLE DU CODE

C'est la règle centrale de toute cette mission.

Je ne veux plus de fichiers interminables contenant plusieurs centaines ou milliers de lignes, avec des responsabilités métier et techniques mélangées.

### 3.1. Limite stricte de lignes

Chaque fichier source maintenu ou nouvellement créé doit respecter :

| Niveau | Nombre de lignes |
|---|---:|
| Taille idéale | 100 à 150 lignes |
| Taille recommandée | 150 à 200 lignes |
| Limite absolue | 220 lignes |
| Au-delà de 220 lignes | Refactorisation obligatoire |

La limite est calculée sur les lignes physiques du fichier, imports, commentaires et lignes vides compris.

Un fichier de 215 lignes ne constitue pas un objectif de qualité : il doit être réexaminé pour rechercher une séparation naturelle.

Aucune solution consistant à condenser artificiellement le code sur une même ligne n'est autorisée.

### 3.2. Exceptions

Les fichiers générés automatiquement ne doivent pas être découpés manuellement :

- package-lock.json ;
- bun.lock ;
- snapshots générés par Drizzle ;
- fichiers minifiés ;
- distributions compilées ;
- service workers générés ;
- fichiers produits par des outils de build.

Les anciennes migrations de base déjà appliquées ne doivent jamais être réécrites simplement pour respecter la limite de lignes.

Les exceptions doivent être documentées.

Les nouvelles migrations SQL doivent rester courtes et ciblées, sans découper artificiellement une migration transactionnelle cohérente.

### 3.3. Règle de refactorisation

Lorsqu'un fichier dépasse la limite, tu dois :

1. Examiner son contenu intégral.
2. Identifier les responsabilités présentes.
3. Identifier les fonctions et composants indépendants.
4. Identifier les dépendances partagées.
5. Identifier les règles métier.
6. Concevoir une nouvelle organisation.
7. Créer les sous-fichiers correspondants.
8. Déplacer progressivement les responsabilités.
9. Conserver les interfaces publiques nécessaires.
10. Mettre à jour les imports.
11. Exécuter les tests.
12. Vérifier que le fichier initial ne contient plus qu'une responsabilité cohérente.

Ne crée pas des fichiers artificiellement petits contenant seulement une fonction de deux lignes sans justification.

La modularité doit améliorer la compréhension, et non multiplier inutilement les fichiers.

---

## 4. PRINCIPES DE PROGRAMMATION OBLIGATOIRES

Appliquer rigoureusement les principes suivants :

### SOLID

- Single Responsibility Principle : une responsabilité principale par module.
- Open/Closed Principle : extension sans modification incontrôlée du code existant.
- Liskov Substitution Principle : interfaces respectées par les implémentations.
- Interface Segregation Principle : interfaces ciblées et cohérentes.
- Dependency Inversion Principle : dépendances injectées lorsque cela améliore réellement la séparation des responsabilités.

### Autres principes

- DRY : éviter les duplications.
- KISS : privilégier les solutions simples.
- YAGNI : ne pas construire des abstractions inutiles.
- Separation of Concerns : séparer les préoccupations métier, techniques et visuelles.
- Composition over Inheritance.
- Fail Fast.
- Explicit over Implicit.
- Type Safety.
- Clean Code.
- Defensive Programming lorsque la sécurité métier l'exige.

### Interdictions

Ne pas produire :

- des composants React gigantesques ;
- des fonctions gérant plusieurs opérations métier ;
- des classes statiques simulant une véritable persistance ;
- des fichiers contenant simultanément routes, SQL et règles de gestion ;
- des conditions imbriquées excessivement complexes ;
- des types `any` utilisés pour contourner TypeScript ;
- des données fictives dans les services de production ;
- des valeurs métier importantes codées en dur ;
- des duplications de logique entre frontend et backend ;
- des fonctions silencieuses qui masquent les erreurs ;
- des imports circulaires ;
- des abstractions génériques sans utilité réelle.

Chaque fonction doit avoir une finalité compréhensible et clairement identifiable.

---

## 5. RÈGLE ABSOLUE : PRÉSERVER LA LOGIQUE MÉTIER

Tu ne dois jamais confondre refactorisation technique et modification fonctionnelle.

Une refactorisation doit conserver le comportement du programme.

Avant de déplacer ou réécrire un composant, tu dois identifier :

- ses fonctionnalités ;
- ses entrées ;
- ses sorties ;
- ses appels API ;
- son état local ;
- ses effets secondaires ;
- ses événements ;
- ses validations ;
- ses permissions ;
- ses dépendances ;
- ses règles de calcul ;
- ses relations avec les autres écrans.

### Procédure obligatoire

Pour chaque fichier important :

1. Lire le fichier entièrement.
2. Recenser les comportements visibles.
3. Identifier les contrats publics.
4. Écrire les tests de caractérisation.
5. Concevoir le découpage.
6. Effectuer le refactoring.
7. Comparer le comportement avant/après.
8. Exécuter les tests.
9. Corriger toute régression.
10. Documenter la modification.

Ne supprime jamais une fonctionnalité parce qu'elle semble redondante sans avoir vérifié tous ses consommateurs.

Ne remplace jamais une opération réelle par une donnée fictive pour obtenir un test vert.

### Préservation des API

Conserver autant que possible :

- les signatures des fonctions frontend ;
- les paramètres des appels API ;
- les structures des réponses ;
- les noms des propriétés publiques ;
- les conventions de navigation ;
- les événements métier ;
- les états des composants ;
- les contrats de session.

Lorsqu'une amélioration nécessite un changement de contrat, créer une transition compatible et documentée.

Ne casse pas simultanément tous les consommateurs d'une API.

---

## 6. PHASE 0 — AUDIT TECHNIQUE ET ÉTABLISSEMENT DE LA BASELINE

Avant toute modification :

### 6.1. Examiner le dépôt

Analyser :

- tous les fichiers source ;
- les dépendances ;
- les scripts npm ;
- les configurations ;
- les tests ;
- les migrations SQL ;
- le schéma Drizzle ;
- la documentation ;
- le workflow GitHub Actions ;
- les services métier ;
- les composants frontend ;
- les appels API ;
- les fichiers PWA ;
- les scripts de maintenance.

Examiner également l'historique Git.

IMPORTANT : la suppression du backend Go dans la branche actuelle ne doit pas conduire à perdre la logique métier historique.

Utiliser l'historique Git, notamment la dernière révision précédant la migration Node.js, pour récupérer les contrats API et les comportements métier de l'ancien backend.

La version historique sert exclusivement de référence métier et de source de comparaison. Elle ne doit pas être réintroduite comme backend.

### 6.2. Établir un inventaire

Créer ou actualiser :

`docs/quality/REPOSITORY_AUDIT.md`

`docs/quality/FILE_COMPLEXITY_REPORT.md`

`docs/quality/FEATURE_PRESERVATION_MATRIX.md`

`docs/quality/REFACTORING_ROADMAP.md`

Le rapport de complexité doit identifier :

- les fichiers dépassant 220 lignes ;
- les responsabilités mélangées ;
- les dépendances circulaires ;
- les composants trop volumineux ;
- les fonctions complexes ;
- les duplications ;
- les fonctions simulées ;
- les modules sans persistance réelle.

### 6.3. Baseline des tests

Exécuter les commandes disponibles :

```bash
npm ci
npm ci --prefix backend-node
npm run lint
npm test
npm run build
npm run typecheck:backend
npm run test:backend
npm audit --prefix backend-node
git diff --check
```

Noter les résultats avant toute modification.

Distinguer les erreurs déjà présentes des erreurs introduites par les changements.

Ne jamais prétendre qu'une vérification est réussie lorsqu'elle n'a pas été exécutée.

---

## 7. PHASE 1 — RÉPARATION DU FRONTEND

La priorité est de restaurer un frontend cohérent et compilable.

### 7.1. Corriger App.tsx

Fichier :

`src/App.tsx`

État constaté : fichier de 149 lignes présentant des erreurs de syntaxe TypeScript dans la dernière exécution CI.

Reprendre complètement sa structure logique.

Il doit uniquement orchestrer :

- les providers ;
- la navigation ;
- les layouts ;
- les gardes d'authentification ;
- les vues principales ;
- les espaces client et SuperAdmin.

Les traitements complexes doivent être déplacés dans des modules spécialisés.

Supprimer les initialisations fictives et reconnecter les vrais services.

Ne pas introduire de logique métier dans le composant principal.

### 7.2. Réparer les stores

Examiner :

`src/stores/useAuthStore.ts`

`src/stores/useDataStore.ts`

Actuellement, plusieurs opérations sont neutralisées ou retournent des valeurs nulles.

Restaurer :

- la restauration de session ;
- la récupération réelle du workspace ;
- le chargement des données ;
- le rafraîchissement ;
- la gestion des erreurs ;
- les transitions de session ;
- la déconnexion ;
- le changement de station.

Éviter de conserver plusieurs états représentant simultanément la même donnée.

Une source d'état cohérente doit être définie pour les données partagées.

### 7.3. Découper les grands composants

Les fichiers suivants sont des priorités de refactorisation.

Ta première tâche est de cartographier leurs responsabilités avant tout déplacement.

| Fichier | Lignes constatées |
|---|---:|
| `src/components/SettingsView.tsx` | 1 362 |
| `src/components/PlanningView.tsx` | 1 173 |
| `src/components/CashRegisterView.tsx` | 1 073 |
| `src/components/SuperAdminView.tsx` | 1 018 |
| `src/components/InventoryView.tsx` | 904 |
| `src/lib/api.ts` | 1 492 |
| `src/lib/auth.ts` | 372 |
| `src/lib/offlineCashQueue.ts` | 370 |
| `backend-node/src/db/schema.ts` | 322 |

Ces valeurs correspondent à la révision de référence et doivent être recalculées sur le dépôt réel avant intervention.

### 7.4. Exemple de découpage de la caisse

Ne conserve pas toute la logique dans `CashRegisterView.tsx`.

Étudier une organisation de ce type :

```text
src/features/cash/
├── pages/
│   └── CashRegisterPage.tsx
├── components/
│   ├── CashHeader.tsx
│   ├── CashSessionPanel.tsx
│   ├── CashPaymentPanel.tsx
│   ├── CashLedgerTable.tsx
│   ├── CashClosurePanel.tsx
│   └── CashHistoryPanel.tsx
├── hooks/
│   ├── useCashSession.ts
│   ├── useCashOperations.ts
│   └── useCashHistory.ts
├── utils/
│   └── cashCalculations.ts
└── types/
    └── cash.types.ts
```

Les noms sont indicatifs : examiner le code actuel avant de fixer la structure finale.

Chaque sous-composant doit avoir une responsabilité indépendante.

Les calculs financiers doivent rester centralisés et testés.

Conserver le fonctionnement des formulaires, modales, raccourcis, interactions et reçus.

### 7.5. Exemple de découpage des paramètres

Pour `SettingsView.tsx`, séparer les domaines :

```text
src/features/settings/
├── pages/
│   └── SettingsPage.tsx
├── components/
│   ├── CompanySettings.tsx
│   ├── StationSettings.tsx
│   ├── BaySettings.tsx
│   ├── CatalogSettings.tsx
│   ├── TariffSettings.tsx
│   ├── PermissionSettings.tsx
│   └── SmsSettings.tsx
├── hooks/
│   └── useSettings.ts
└── types/
    └── settings.types.ts
```

Les paramètres doivent conserver leurs droits d'accès et leurs règles existantes.

### 7.6. Planning, inventaire et SuperAdmin

Appliquer la même méthode.

Planning :

- calendrier ;
- équipes ;
- rotations ;
- pointages ;
- absences ;
- gestion des laveurs.

Inventaire :

- catalogue ;
- mouvements de stock ;
- consommation ;
- réapprovisionnement ;
- seuils ;
- alertes.

SuperAdmin :

- tableau de bord ;
- gestion des entreprises ;
- abonnements ;
- offres commerciales ;
- paiements manuels ;
- support ;
- statistiques ;
- administration globale.

Ne transforme pas un écran complet en plusieurs composants qui ne font que transmettre des props sans responsabilité réelle.

---

## 8. PHASE 2 — REFACTORISATION DE L'API FRONTEND

Fichier prioritaire :

`src/lib/api.ts`

Ce fichier compte actuellement 1 492 lignes.

Il doit devenir une façade légère conservant les exports publics utilisés par les écrans existants.

Étudier l'organisation suivante :

```text
src/lib/api/
├── client.ts
├── request.ts
├── api-error.ts
├── api-types.ts
├── auth.api.ts
├── workspace.api.ts
├── tickets.api.ts
├── cash.api.ts
├── customers.api.ts
├── vehicles.api.ts
├── catalog.api.ts
├── inventory.api.ts
├── planning.api.ts
├── washers.api.ts
├── settings.api.ts
├── subscriptions.api.ts
├── analytics.api.ts
└── admin.api.ts
```

Chaque domaine doit posséder ses appels API clairement identifiés.

### Règles

- Un client HTTP centralisé.
- Une gestion cohérente des erreurs.
- Une gestion centralisée des en-têtes.
- Une authentification cohérente.
- Des validations de réponses lorsque nécessaire.
- Des types stricts.
- Des requêtes sans duplication.
- Des délais d'attente et une gestion des indisponibilités adaptés.

Conserver les anciens exports au travers d'une façade de compatibilité le temps de migrer les imports.

Ne renommer toutes les fonctions simultanément que si les tests et les consommateurs ont été identifiés.

---

## 9. PHASE 3 — REFACTORISATION DE L'AUTHENTIFICATION

Fichier :

`src/lib/auth.ts`

Créer des responsabilités distinctes :

```text
src/lib/auth/
├── auth-client.ts
├── auth-session.ts
├── auth-storage.ts
├── auth-callback.ts
├── auth-validation.ts
└── auth.types.ts
```

Côté backend :

```text
backend-node/src/modules/auth/
├── auth.routes.ts
├── auth.schemas.ts
├── auth-service.ts
├── token-verifier.ts
├── membership-repository.ts
└── auth.types.ts
```

Adapter les fichiers à l'organisation réelle et éviter les couches inutiles.

### Corriger impérativement

- Les tokens de démonstration.
- Les fonctions de connexion fictives.
- Les fonctions d'inscription simulées.
- Le renouvellement fictif des tokens.
- Les identifiants tenant/station codés en dur.
- Les sessions incohérentes entre frontend et backend.
- Les contrats de restauration de session.
- Les parcours de récupération et de changement de mot de passe.

L'authentification doit être réellement intégrée à Neon Auth.

Vérifier la documentation officielle et les mécanismes actuellement supportés par Neon Auth avant de choisir son mode d'intégration.

La vérification de signature JWT doit rester côté serveur.

Aucun rôle communiqué par le frontend ne doit constituer une preuve d'autorisation.

Ne jamais exposer les secrets dans les variables VITE, les bundles frontend ou les logs.

### Contrat de session

Définir un contrat unique comprenant au minimum :

- subject utilisateur immuable ;
- email vérifié lorsqu'il est disponible ;
- memberships ;
- tenant actif ;
- station active ;
- rôle effectif ;
- permissions effectives ;
- informations d'expiration nécessaires.

Le frontend et le backend doivent partager le même contrat typé et testé.

---

## 10. PHASE 4 — REFACTORISATION DU BACKEND NODE

Le backend doit respecter une architecture modulaire.

Organisation cible :

```text
backend-node/src/
├── server.ts
├── app.ts
├── config/
├── plugins/
├── db/
│   ├── schema/
│   ├── repositories/
│   └── database.ts
├── lib/
├── modules/
│   ├── auth/
│   ├── authorization/
│   ├── workspace/
│   ├── tenants/
│   ├── stations/
│   ├── tickets/
│   ├── wash-orders/
│   ├── customers/
│   ├── catalog/
│   ├── cash/
│   ├── inventory/
│   ├── washers/
│   ├── planning/
│   ├── members/
│   ├── analytics/
│   ├── subscription/
│   ├── support/
│   ├── settings/
│   └── admin/
└── scripts/
```

### Responsabilités de chaque module

Lorsque la complexité du domaine le justifie :

`*.routes.ts` : définition des endpoints.

`*.schemas.ts` : validation des requêtes et réponses.

`*.service.ts` : orchestration et règles métier.

`*.repository.ts` : accès et persistance PostgreSQL.

`*.types.ts` : contrats TypeScript.

`*.test.ts` : tests du domaine.

Un fichier peut combiner deux responsabilités étroitement liées dans un petit module, mais jamais mélanger arbitrairement toutes les couches.

### Règle importante

Les handlers Fastify ne doivent pas contenir les calculs financiers ni les requêtes SQL métier directement.

Les services métier ne doivent pas dépendre directement de l'objet HTTP Request.

Les repositories doivent être responsables de la persistance et du filtrage des données par périmètre.

Les dépendances doivent être injectées de manière explicite.

### Fichiers prioritaires

Refactoriser notamment :

- `backend-node/src/app.ts`
- `backend-node/src/db/schema.ts`
- `backend-node/src/modules/auth/`
- `backend-node/src/modules/cash/`
- `backend-node/src/modules/tickets/`
- `backend-node/src/modules/analytics/`
- les modules clients, stocks, planning, abonnement et administration.

Le fichier `app.ts` doit devenir un véritable point de composition des plugins et routes, et non un conteneur de tous les traitements métier.

---

## 11. PHASE 5 — RÉCONCILIATION DE LA BASE NEON

C'est une phase critique.

Le schéma SQL historique et le nouveau modèle Drizzle présentent des divergences.

Ne considère pas le fichier `backend-node/src/db/schema.ts` comme une description automatiquement fidèle de la base réelle.

Ne considère pas davantage les migrations générées comme une preuve que la migration est sûre.

### Objectifs

1. Reconstituer le schéma historique complet.
2. Examiner les migrations du dépôt et l'historique Git.
3. Identifier toutes les tables métier.
4. Comparer colonnes, types, contraintes, index et relations.
5. Identifier les données déjà présentes.
6. Comparer le schéma historique avec le modèle Drizzle.
7. Identifier les tables absentes du SQL initial.
8. Définir un schéma canonique.
9. Organiser les migrations additives.
10. Documenter les migrations nécessaires.

Retrouver particulièrement les structures liées :

- aux memberships ;
- aux rôles ;
- aux permissions ;
- au grand livre de caisse ;
- aux clients ;
- aux véhicules ;
- aux commandes ;
- aux abonnements ;
- aux journaux d'audit ;
- à l'idempotence.

### Stratégie PRESERVE

Interdictions absolues :

- DROP TABLE non justifié et non autorisé ;
- TRUNCATE ;
- RESET de la base ;
- suppression des historiques ;
- remplacement d'identifiants existants ;
- réinitialisation des tenants ;
- réécriture de migrations déjà appliquées ;
- lancement d'une migration destructive sur la production.

Toute modification doit privilégier :

ADD → BACKFILL → VERIFY → COMPATIBILITY → VALIDATE.

Les opérations sur une base réelle doivent être effectuées seulement dans un environnement autorisé, avec une sauvegarde restaurable.

Si l'accès Neon n'est pas disponible, préparer les scripts, les contrôles et les migrations, mais ne jamais prétendre que la base distante a été vérifiée.

### Architecture Drizzle

Séparer le schéma par domaine :

```text
backend-node/src/db/schema/
├── index.ts
├── tenants.schema.ts
├── stations.schema.ts
├── users.schema.ts
├── members.schema.ts
├── customers.schema.ts
├── tickets.schema.ts
├── cash.schema.ts
├── inventory.schema.ts
├── planning.schema.ts
├── subscriptions.schema.ts
└── audit.schema.ts
```

Respecter les noms et types du schéma canonique effectivement validé.

Les montants financiers doivent être conservés en entiers FCFA.

Ne pas introduire arbitrairement des `numeric` décimaux dans des tables historiques qui utilisent des montants entiers.

---

## 12. PHASE 6 — RESTAURATION DES FONCTIONNALITÉS MÉTIER

Les services de démonstration doivent disparaître des parcours de production.

L'existence d'une classe TypeScript n'est pas une preuve qu'une fonctionnalité est opérationnelle.

Chaque service doit être connecté à la base et accompagné de tests.

### 12.1. Tickets et commandes

- Création de tickets.
- Numérotation fiable.
- Affectation des baies.
- Affectation des laveurs.
- Mise à jour des statuts.
- Calcul des tarifs.
- Options supplémentaires.
- Historique des lavages.
- Gestion des annulations.

La création transactionnelle existante doit être réellement appelée par la route Fastify.

Contrôler la cohérence entre `TicketsService` et `TicketsService` transactionnel.

L'idempotence doit vérifier le contenu canonique de la requête, et non simplement réutiliser une chaîne constante comme empreinte.

Une clé réutilisée avec un contenu différent doit produire un conflit explicite.

### 12.2. Caisse et grand livre

Le domaine caisse est prioritaire.

Toutes les opérations doivent être réelles :

- ouverture de caisse ;
- fond initial ;
- encaissements ;
- monnaie rendue ;
- dépenses ;
- remboursements ;
- commissions des laveurs ;
- clôture ;
- écarts de caisse ;
- historique ;
- rapports.

Règles non négociables :

- Montants en entiers FCFA.
- Aucune suppression d'écriture financière validée.
- Grand livre append-only.
- Remboursement par écriture compensatoire.
- Motif obligatoire.
- Protection contre le sur-remboursement.
- Idempotence PostgreSQL durable.
- Transactions atomiques.

Le service ne doit jamais fabriquer un montant, un identifiant ou une clôture fictive.

### 12.3. Clients et véhicules

Restaurer :

- création de clients ;
- modification ;
- recherche ;
- consultation des véhicules ;
- rattachement véhicule/client ;
- historique des lavages ;
- fidélisation ;
- conservation du prix historique des prestations.

### 12.4. Catalogue et tarifs

Restaurer :

- catégories de véhicules ;
- prestations ;
- forfaits ;
- options ;
- prix par catégorie ;
- commissions ;
- paramètres de durée ;
- historique des prix appliqués aux commandes.

### 12.5. Stocks

Restaurer :

- inventaire ;
- approvisionnements ;
- consommations ;
- seuils ;
- alertes ;
- valorisation ;
- mouvements et historique.

Les mouvements doivent rester traçables.

### 12.6. Équipe et planning

Restaurer :

- gestion des laveurs ;
- spécialités ;
- équipes ;
- rotations ;
- planning ;
- absences ;
- présence ;
- commissions ;
- versements.

### 12.7. Abonnements

Préserver le modèle commercial STARTER et PRO défini dans les décisions métier du projet :

- STARTER : 10 000 FCFA ;
- PRO : 20 000 FCFA.

Vérifier la matrice officielle d'entitlements déjà documentée avant toute modification.

Le SuperAdmin reste l'autorité de validation des abonnements et des règlements manuels.

Les données et historiques d'abonnement ne doivent jamais être supprimés lors d'une expiration ou d'un changement de plan.

### 12.8. SuperAdmin

Rendre opérationnels :

- tableau de bord global ;
- gestion des clients SaaS ;
- gestion des entreprises ;
- gestion des abonnements ;
- gestion des plans ;
- validation des paiements manuels ;
- suspension et réactivation ;
- support ;
- rapports globaux.

Ne pas afficher des statistiques générées artificiellement.

---

## 13. PHASE 7 — AUTORISATIONS ET RBAC

Rendre effectifs les rôles :

- SUPERADMIN ;
- OWNER ;
- MANAGER ;
- CASHIER.

L'OWNER définit les permissions accordées au MANAGER dans les limites autorisées.

Le MANAGER ne possède jamais automatiquement les privilèges de propriétaire.

Conserver les restrictions métier :

- pas de suppression de l'historique de caisse ;
- pas de suppression de l'historique des lavages ;
- pas de création de stations supplémentaires ;
- pas de modification autonome du plan d'abonnement ;
- aucune auto-attribution de privilèges ;
- aucune élévation vers OWNER ou SUPERADMIN.

Les droits doivent être appliqués côté backend sur toutes les routes sensibles.

Ne pas se contenter de masquer les boutons dans React.

Chaque requête doit vérifier :

- l'identité ;
- le membership ;
- le tenant ;
- la station ;
- les permissions ;
- les entitlements du plan.

Le SuperAdmin doit disposer d'un modèle d'autorisation global distinct du membership ordinaire d'un tenant.

Toute erreur de résolution des permissions doit entraîner un refus d'accès, jamais une autorisation par défaut.

---

## 14. PHASE 8 — MODE HORS LIGNE CONTROLLED

Conserver l'architecture IndexedDB existante, en la refactorisant sans perte de données.

Découpage possible :

```text
src/lib/offline/
├── database.ts
├── queue.repository.ts
├── queue.service.ts
├── queue-sync.ts
├── queue-validation.ts
├── conflict-handler.ts
└── offline.types.ts
```

### Règles métier

- Ne pas créer de tickets hors ligne.
- Ne pas créer de nouvelles commandes hors ligne.
- Ne pas autoriser de mutations financières non prévues.
- Préserver le périmètre hors ligne contrôlé.
- Conserver les anciennes entrées compatibles.
- Ne jamais rejouer une entrée sous un autre compte.
- Ne jamais supprimer automatiquement les conflits.
- Ne jamais perdre une entrée en attente.

La vérification de contexte doit utiliser un subject utilisateur immuable et vérifié, avec tenant et station.

L'adresse e-mail seule ne suffit pas.

### Synchronisation

Mettre en place :

- une file FIFO ;
- une idempotence côté PostgreSQL ;
- des reprises contrôlées ;
- des conflits explicites ;
- une coordination entre onglets ;
- une protection contre les doubles synchronisations ;
- une récupération après fermeture brutale du navigateur ;
- une interface claire sur les opérations en attente.

Les opérations comptables et leurs clés d'idempotence doivent être enregistrées dans la même transaction PostgreSQL.

Ne jamais présenter une opération comme définitivement synchronisée avant son acquittement serveur.

### Protection des tokens

Ne plus transmettre un bearer token longue durée dans une query string SSE.

Revoir le flux temps réel en utilisant un mécanisme d'authentification sûr, compatible avec le navigateur et le serveur.

Vérifier aussi la cohérence du chemin SSE utilisé par le frontend et les routes backend.

---

## 15. PHASE 9 — QUALITÉ FRONTEND ET EXPÉRIENCE UTILISATEUR

Ne pas sacrifier la qualité visuelle pendant la refactorisation.

Préserver la direction artistique actuelle et améliorer sa cohérence.

### Exigences

- Mobile first.
- Responsive desktop/tablette/mobile.
- Mode sombre par défaut.
- Navigation cohérente.
- Composants réutilisables.
- Formulaires validés.
- États de chargement.
- États vides.
- Gestion des erreurs.
- Notifications explicites.
- Modales accessibles.
- Animations maîtrisées.
- Compatibilité avec prefers-reduced-motion.
- Lisibilité des tableaux.
- Confort des opérations de caisse sur mobile.

### Design system

Centraliser progressivement :

- les couleurs ;
- la typographie ;
- les espacements ;
- les rayons ;
- les ombres ;
- les boutons ;
- les champs ;
- les tableaux ;
- les modales ;
- les badges d'état ;
- les notifications.

Ne pas créer une nouvelle identité visuelle indépendante à chaque écran.

Les composants partagés ne doivent pas intégrer les règles métier propres à un seul domaine.

---

## 16. PHASE 10 — TESTS ET PROTECTION ANTI-RÉGRESSION

Les tests sont obligatoires à chaque refactorisation.

### Tests unitaires

Utiliser Vitest pour :

- les calculateurs FCFA ;
- les règles métier ;
- les permissions ;
- la gestion des rôles ;
- les validations ;
- les services ;
- les conflits de synchronisation ;
- les transitions d'état.

### Tests de composants

Ajouter une suite frontend adaptée, notamment avec React Testing Library, pour vérifier les formulaires, composants partagés et interactions principales.

### Tests d'intégration

Utiliser une base PostgreSQL de test isolée pour vérifier :

- transactions ;
- clés d'idempotence ;
- contraintes ;
- accès multi-tenant ;
- isolation station ;
- grand livre ;
- clôtures ;
- permissions.

Les tests simulant le repository ne remplacent pas des tests PostgreSQL réels.

### Tests end-to-end

Utiliser Playwright pour les parcours critiques :

1. Connexion.
2. Restauration de session.
3. Création d'un ticket.
4. Affectation à une baie.
5. Affectation à un laveur.
6. Encaissement en espèces.
7. Édition d'un reçu.
8. Ouverture et clôture de caisse.
9. Consultation de l'historique.
10. Gestion des permissions.
11. Consultation SuperAdmin.
12. Reconnexion après perte réseau.

### Tests obligatoires après chaque lot

```bash
npm run lint
npm test
npm run build
npm run typecheck:backend
npm run test:backend
git diff --check
```

Ajouter les contrôles frontend et PostgreSQL correspondants dès leur introduction.

Ne jamais désactiver un test pour faire passer artificiellement la CI.

---

## 17. PHASE 11 — AUTOMATISATION DE LA LIMITE DE 220 LIGNES

Créer un contrôle automatisé :

`scripts/check-file-length.mjs`

Ce contrôle doit :

1. Scanner les fichiers source maintenus.
2. Compter les lignes physiques.
3. Ignorer les fichiers générés explicitement identifiés.
4. Détecter les fichiers dépassant 220 lignes.
5. Afficher leur chemin et leur nombre de lignes.
6. Retourner un code de sortie non nul si une violation existe.
7. Permettre une exception documentée et limitée lorsque cela est réellement nécessaire.

Ajouter cette vérification dans les scripts npm et GitHub Actions.

Créer si nécessaire :

`docs/quality/FILE_LENGTH_POLICY.md`

Le rapport doit afficher les fichiers les plus volumineux avant et après les refactorisations.

Une refactorisation n'est pas considérée comme terminée si un fichier maintenu dépasse encore 220 lignes sans exception technique documentée.

Ne pas modifier les snapshots générés, les lockfiles et les anciennes migrations déjà appliquées pour faire passer artificiellement ce contrôle.

---

## 18. PHASE 12 — PERFORMANCES ET SÉCURITÉ

### Frontend

- Réduire les composants trop volumineux.
- Éviter les rendus inutiles.
- Utiliser le chargement différé.
- Découper les bundles.
- Optimiser les images.
- Limiter les requêtes répétitives.
- Éviter les chargements inutiles du workspace.
- Mettre en place une gestion cohérente des données mises en cache.

### Backend

- Pagination systématique des listes importantes.
- Requêtes paramétrées.
- Index pertinents.
- Pool PostgreSQL maîtrisé.
- Transactions courtes.
- Gestion centralisée des erreurs.
- Logs structurés.
- Request ID.
- Rate limiting adapté aux opérations.
- Monitoring de la base.
- Health et readiness distincts.

### Sécurité

Vérifier :

- contrôle d'accès ;
- protection multi-tenant ;
- validation des entrées ;
- exposition des secrets ;
- CORS ;
- sécurité des sessions ;
- sécurité des endpoints d'administration ;
- protection contre les injections SQL ;
- absence de tokens dans les URL ;
- absence de données sensibles dans les logs ;
- politique RLS effective ;
- privilèges du compte PostgreSQL.

Examiner également les scripts d'exploitation et de sauvegarde.

Les journaux d'audit doivent être inclus dans les sauvegardes. Les sauvegardes doivent faire l'objet de vérifications et de tests de restauration.

---

## 19. STRATÉGIE D'EXÉCUTION OBLIGATOIRE

Tu dois travailler par lots cohérents.

Ne modifie pas 50 fichiers à la fois sans pouvoir vérifier les conséquences de chaque modification.

### Lot 1 — Stabilisation

- Diagnostic de la CI.
- Correction d'App.tsx.
- Restauration du frontend.
- Correction des stores.
- Rétablissement des contrats essentiels.

### Lot 2 — Refactorisation frontend

- SettingsView.
- PlanningView.
- CashRegisterView.
- SuperAdminView.
- InventoryView.

Découper chaque domaine progressivement.

### Lot 3 — API et authentification

- api.ts.
- auth.ts.
- SessionContext.
- Contrats d'identité.
- Synchronisation des stores.

### Lot 4 — Base de données

- Inventaire Neon.
- Schéma canonique.
- Schémas Drizzle modulaires.
- Migrations additives.
- Vérifications de préservation.

### Lot 5 — Backend

- Routes.
- Services.
- Repositories.
- Validation.
- RBAC.
- Persistance réelle.

### Lot 6 — Domaines métier

Traiter un domaine à la fois :

1. Workspace et stations.
2. Tickets et commandes.
3. Caisse et grand livre.
4. Clients et véhicules.
5. Catalogue et tarifs.
6. Stocks.
7. Laveurs et planning.
8. Abonnements et support.
9. Analytics.
10. SuperAdmin.

### Lot 7 — Synchronisation et PWA

- IndexedDB.
- Identité vérifiée.
- Idempotence.
- Gestion des conflits.
- Récupération après interruption.
- Tests multi-onglets.

### Lot 8 — Stabilisation finale

- Refactorisations restantes.
- Tests complets.
- Sécurité.
- Performance.
- Contrôle de taille des fichiers.
- CI.
- Documentation.

Chaque lot doit être validé avant le suivant.

Ne pas attendre la fin de toute la refonte pour découvrir que le premier lot a cassé les fonctionnalités.

---

## 20. MÉTHODE DE TRAVAIL POUR CHAQUE FICHIER

Pour chaque fichier nécessitant une intervention, produire mentalement et techniquement le raisonnement suivant :

**A. Diagnostic**

- Pourquoi ce fichier est-il difficile à maintenir ?
- Quelles responsabilités mélange-t-il ?
- Quels consommateurs l'utilisent ?
- Quels effets secondaires possède-t-il ?

**B. Conception**

- Quelles responsabilités doivent être séparées ?
- Quels sous-fichiers sont nécessaires ?
- Quels types doivent être partagés ?
- Quels contrats doivent rester stables ?

**C. Refactorisation**

- Créer les sous-fichiers.
- Extraire les composants ou fonctions.
- Déplacer progressivement la logique.
- Mettre à jour les imports.
- Conserver une façade de compatibilité lorsque nécessaire.

**D. Validation**

- TypeScript.
- Tests unitaires.
- Tests d'intégration.
- Tests métier.
- Comparaison du comportement.
- Contrôle du nombre de lignes.
- Analyse du diff Git.

**E. Documentation**

- Ancienne organisation.
- Nouvelle organisation.
- Fichiers créés.
- Fichiers déplacés.
- Fichiers supprimés.
- Justification de chaque changement.

Aucune suppression de code métier ne doit être effectuée sans connaître son utilisation.

---

## 21. GOUVERNANCE GIT ET PROTECTION DU PROJET

Avant toute intervention :

```bash
git status
git branch --show-current
git log --oneline -10
```

Créer une branche dédiée à la modernisation, sans travailler directement sur `main`.

Convention suggérée :

`refactor/servlavauto-professional-quality`

Règles :

- Ne jamais écraser les modifications de l'utilisateur.
- Ne jamais exécuter de reset destructif.
- Ne jamais forcer un push.
- Ne pas réécrire l'historique Git.
- Ne pas supprimer les sources historiques utiles.
- Ne pas exposer de secrets.
- Effectuer des modifications petites et contrôlables.
- Produire des commits cohérents si l'environnement autorise les commits.
- Garder une possibilité de retour arrière.

Ne jamais effectuer de migration distante ou de déploiement de production sans autorisation explicite.

---

## 22. CRITÈRES DE VALIDATION FINALE

ServLavAuto ne peut être déclaré terminé que lorsque les conditions suivantes sont vérifiées.

### Architecture et qualité

- [ ] Backend Node.js/TypeScript exclusivement.
- [ ] Architecture frontend organisée par domaines.
- [ ] Architecture backend organisée par modules.
- [ ] Fichiers maintenus de 200 lignes idéalement, 220 maximum hors exceptions justifiées.
- [ ] Absence de fonctions métier monolithiques.
- [ ] Absence de duplication majeure.
- [ ] Typage cohérent.
- [ ] Dépendances maîtrisées.
- [ ] Documentation actualisée.

### Fonctionnalités

- [ ] Authentification Neon Auth réelle.
- [ ] RBAC effectif côté serveur.
- [ ] Isolation multi-tenant.
- [ ] Isolation multi-stations.
- [ ] Création des tickets.
- [ ] Gestion des baies.
- [ ] Gestion des laveurs.
- [ ] Clients et véhicules.
- [ ] Catalogue et tarifs.
- [ ] Caisse opérationnelle.
- [ ] Grand livre immuable.
- [ ] Remboursements compensatoires.
- [ ] Stocks et mouvements.
- [ ] Planning.
- [ ] Abonnements STARTER/PRO.
- [ ] SuperAdmin opérationnel.
- [ ] Reçus et impressions.
- [ ] PWA et mode hors ligne contrôlé.

### Base de données

- [ ] Schéma historique réconcilié.
- [ ] Migrations préservant les données.
- [ ] Contraintes vérifiées.
- [ ] RLS réellement testée.
- [ ] Idempotence persistante.
- [ ] Transactions métier fiables.
- [ ] Historique financier conservé.
- [ ] Sauvegardes vérifiables.

### Tests et livraison

- [ ] Compilation frontend réussie.
- [ ] Compilation backend réussie.
- [ ] Typechecks réussis.
- [ ] Tests unitaires réussis.
- [ ] Tests d'intégration réussis.
- [ ] Tests end-to-end des parcours critiques réussis.
- [ ] CI GitHub verte.
- [ ] Aucun test désactivé pour masquer un problème.
- [ ] Audit de sécurité effectué.
- [ ] Limites de taille vérifiées.
- [ ] Rapport de préproduction disponible.

---

## 23. LIVRABLES OBLIGATOIRES

À la fin de la mission, produire les documents suivants :

`docs/quality/FINAL_TECHNICAL_REPORT.md`

Bilan complet de l'état technique final.

`docs/quality/REFACTORING_CHANGELOG.md`

Liste des refactorisations effectuées, avec justification.

`docs/quality/FILE_COMPLEXITY_REPORT.md`

Comparaison du nombre de lignes avant/après pour chaque fichier concerné.

`docs/quality/FEATURE_PRESERVATION_MATRIX.md`

Tableau des fonctionnalités conservées, corrigées, améliorées et testées.

`docs/quality/API_CONTRACTS.md`

Documentation des contrats frontend/backend.

`docs/quality/DATABASE_PRESERVATION_REPORT.md`

Compte rendu de la réconciliation du schéma et des migrations.

`docs/quality/TEST_AND_CI_REPORT.md`

Résultats réels des tests, builds et contrôles CI.

`docs/quality/KNOWN_LIMITATIONS.md`

Liste précise de tout ce qui demeure bloqué ou non vérifié.

---

## 24. FORMAT DU COMPTE RENDU À CHAQUE LOT

Après chaque lot, fournir :

1. Objectif du lot.
2. Problèmes identifiés.
3. Fichiers examinés.
4. Fichiers créés.
5. Fichiers refactorisés.
6. Fichiers supprimés, avec justification.
7. Fonctionnalités métier préservées.
8. Fonctionnalités corrigées.
9. Tests exécutés et résultats.
10. Nombre de lignes avant/après.
11. Risques restants.
12. Prochaine étape.

Ne pas déclarer une fonctionnalité terminée sur la seule base de la création d'un fichier.

Une fonctionnalité est terminée uniquement si son parcours réel fonctionne, sa persistance est effective et ses tests sont concluants.

---

# DIRECTIVE FINALE

Tu dois agir comme un ingénieur logiciel senior responsable de la qualité et de la pérennité d'un ERP SaaS.

Je privilégie :

- un code court plutôt qu'un fichier gigantesque ;
- plusieurs modules cohérents plutôt qu'un composant monolithique ;
- des services testables plutôt que des fonctions simulées ;
- une logique métier préservée plutôt qu'une réécriture hasardeuse ;
- une architecture claire plutôt qu'une multiplication d'abstractions ;
- des modifications contrôlées plutôt que des transformations globales ;
- des preuves de fonctionnement plutôt que des déclarations de réussite.

**Ne cherche pas à terminer rapidement en sacrifiant la qualité.**

**Ne réécris pas ce qui fonctionne simplement pour donner l'impression d'une refonte.**

**Ne supprime jamais une fonctionnalité métier sans preuve qu'elle est inutile et sans validation de ses consommateurs.**

Tu dois avancer méthodiquement, domaine par domaine, fichier par fichier, avec des validations régulières.

Le but final est de construire une base de code professionnelle dans laquelle un développeur peut comprendre rapidement chaque module, identifier précisément où effectuer une correction, ajouter une fonctionnalité sans fragiliser les autres domaines et maintenir ServLavAuto sur le long terme.

Commence par la phase 0, puis exécute réellement les phases dans l'ordre, sans te limiter à un rapport d'audit ou à une proposition d'architecture.

**La qualité du code, la préservation de la logique métier, la sécurité des données et l'absence de régression sont les critères prioritaires de réussite.**
