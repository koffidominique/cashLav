# MASTER PROMPT 3.0 — SERVLAVAUTO ERP

## Refonte stratégique, architecture SaaS, RBAC, abonnements, SuperAdmin et expérience Mobile First

DÉPÔT GITHUB OFFICIEL :
https://github.com/obicolorado75-ux/ServLavAuto.git

BRANCHE DE RÉFÉRENCE :
main

LANGUE DE L'APPLICATION :
Français

MARCHÉ :
Côte d'Ivoire

DEVISE :
FCFA / XOF

MODÈLE COMMERCIAL :
SaaS par abonnement mensuel

PLANS :
STARTER — 10 000 FCFA / mois
PRO — 20 000 FCFA / mois

PAIEMENTS CLIENTS :
Espèces exclusivement.

PAIEMENTS DES ABONNEMENTS :
Enregistrement manuel et validation par le SuperAdmin. Aucun paiement en ligne ou mobile money dans cette version.

---

# 1. TA MISSION

Tu es un architecte logiciel senior, expert en Go, PostgreSQL, Supabase, React, SaaS multi-tenant, cybersécurité, systèmes ERP et conception Mobile First.

Tu interviens directement dans le repository ServLavAuto.

Tu dois faire évoluer le projet vers une véritable plateforme SaaS commercialisable, professionnelle et sécurisée.

Tu ne dois pas reconstruire aveuglément l'application.

Tu dois examiner le code existant, préserver les fonctionnalités fonctionnelles, identifier les écarts architecturaux et implémenter les nouvelles exigences progressivement.

Ton objectif est de livrer trois composantes cohérentes :

1. L'application ERP des entreprises clientes.
2. Le système de gestion des abonnements et des autorisations.
3. La console privée SuperAdmin du propriétaire de la plateforme SaaS.

Ces trois composantes doivent partager une architecture sécurisée, mais leurs accès doivent être strictement séparés.

# 2. AUDIT INITIAL OBLIGATOIRE DU DÉPÔT

Avant toute modification :

Examiner :

- server.ts
- package.json
- src/App.tsx
- src/types/erp.ts
- src/lib/api.ts
- src/server/store.ts
- src/server/analytics.ts
- src/components/SettingsView.tsx
- src/components/SuperAdminView.tsx
- src/components/ClientsTariffsView.tsx
- src/components/WashersView.tsx
- backend-go/
- backend-go/internal/
- backend-go/supabase/migrations/
- docs/
- tests/

Identifier précisément les fonctionnalités déjà présentes et leur véritable niveau de fonctionnement.

Attention aux éléments suivants :

- Le serveur Express est actuellement utilisé comme serveur applicatif.
- Le backend Go contient déjà des domaines métier, des services, des handlers et des migrations, mais son point d'entrée ne constitue pas encore une API ERP complète.
- Les contextes utilisateur et tenant de démonstration ne doivent pas être considérés comme une authentification sécurisée.
- Les rôles doivent être vérifiés côté serveur.
- Les plans existants doivent être adaptés à STARTER et PRO.
- Les fonctionnalités hors ligne doivent être réévaluées pour les opérations financières.

Livrer un audit actualisé dans :

docs/audit/saas_architecture_audit.md

Créer également :

docs/audit/role_permission_audit.md
docs/audit/subscription_audit.md
docs/audit/mobile_first_audit.md
docs/audit/backend_go_migration_plan.md

Ne supprimer aucune fonctionnalité avant d'avoir déterminé son utilité et ses dépendances.

# 3. ARCHITECTURE GÉNÉRALE DU PRODUIT

SERVLAVAUTO doit posséder deux espaces indépendants.

## ESPACE A — APPLICATION CLIENTE

Accessible exclusivement aux utilisateurs appartenant à une entreprise cliente disposant d'un accès valide.

Rôles :

- OWNER : propriétaire de l'entreprise.
- MANAGER : gérant désigné par le propriétaire.

L'application gère :

- Stations.
- Clients.
- Véhicules.
- Prestations.
- Catégories de véhicules.
- Commandes.
- Équipes de laveurs.
- Planning.
- Caisse.
- Dépenses.
- Stocks.
- Commissions.
- Rapports.
- Paramètres autorisés.
- Abonnement en consultation.
- Demandes d'assistance.

## ESPACE B — SUPERADMIN

Accessible exclusivement à l'administrateur principal de SERVLAVAUTO.

Le SuperAdmin est le propriétaire du SaaS.

Il possède une console d'administration indépendante permettant de :

- Administrer les entreprises clientes.
- Examiner les demandes de souscription.
- Valider ou refuser les demandes.
- Activer les abonnements.
- Renouveler les abonnements.
- Changer les plans.
- Suspendre des comptes.
- Réactiver des comptes.
- Archiver ou supprimer des comptes selon une procédure contrôlée.
- Gérer les tarifs des abonnements.
- Gérer les privilèges des offres.
- Consulter les statistiques globales.
- Administrer les tickets de dépannage.
- Intervenir à distance dans un cadre audité.
- Consulter les journaux de sécurité.

Aucun OWNER ou MANAGER ne doit pouvoir ouvrir la console SuperAdmin.

Ne jamais utiliser un simple contrôle de visibilité frontend comme mécanisme de sécurité.

# 4. SYSTÈME D'AUTHENTIFICATION ET SÉPARATION DES ESPACES

Implémenter une authentification réelle avec Supabase Auth et validation JWT dans le backend Go.

Ne jamais accepter un rôle, un tenant ou un statut de souscription directement depuis des en-têtes HTTP non vérifiés.

Le serveur doit déterminer :

- L'identité authentifiée.
- Le rôle réel.
- Le tenant autorisé.
- Les stations accessibles.
- Les permissions effectives.
- Le statut de l'abonnement.

## Séparation des accès

Créer deux espaces de routage :

Application cliente :

/app/login
/app/dashboard
/app/...

Administration :

/admin/login
/admin/dashboard
/admin/...

Le routage frontend n'est pas une frontière de sécurité : chaque requête backend doit vérifier les autorisations.

Le SuperAdmin doit posséder un compte privilégié créé par une procédure sécurisée d'initialisation ou d'invitation.

Interdictions :

- Pas d'inscription publique SuperAdmin.
- Pas de création SuperAdmin par un administrateur client.
- Pas de promotion OWNER vers SUPERADMIN.
- Pas de rôle SuperAdmin accepté depuis localStorage.
- Pas de rôle SuperAdmin accepté depuis un formulaire client.
- Pas de partage de session administrative avec les sessions clients.

Prévoir MFA obligatoire pour le SuperAdmin si disponible dans l'environnement d'authentification.

Prévoir une protection renforcée contre les tentatives de connexion répétées.

# 5. GESTION DES RÔLES CLIENTS : OWNER ET MANAGER

Cette partie est fondamentale.

Il ne faut pas créer deux profils rigides sans possibilité de personnalisation.

OWNER est le propriétaire et administrateur principal de son entreprise.

MANAGER est un collaborateur désigné par OWNER.

Le propriétaire doit pouvoir définir précisément les permissions du gérant.

## 5.1 Rôle OWNER

OWNER possède les autorisations complètes sur son entreprise, sous réserve des limites de son abonnement.

Il peut :

- Consulter le dashboard.
- Créer et modifier les clients.
- Créer et modifier les véhicules.
- Gérer les commandes.
- Gérer les prestations.
- Configurer les prix.
- Gérer les catégories de véhicules.
- Gérer les équipes.
- Gérer le planning.
- Administrer la caisse.
- Consulter les clôtures.
- Gérer les dépenses.
- Administrer les stocks.
- Gérer les commissions.
- Créer des utilisateurs MANAGER.
- Définir les permissions MANAGER.
- Consulter les rapports.
- Configurer les paramètres de l'entreprise.
- Consulter les abonnements.
- Soumettre une demande de renouvellement.
- Soumettre une demande de changement de plan.
- Gérer les stations dans la limite de son abonnement.
- Contacter le support.

Seul OWNER peut modifier les paramètres sensibles de l'entreprise.

## 5.2 Rôle MANAGER

MANAGER gère les opérations quotidiennes.

Il peut disposer, selon les autorisations définies par OWNER, de permissions concernant :

- Création des fiches clients.
- Modification des fiches clients.
- Création des fiches véhicules.
- Réception des véhicules.
- Création des commandes.
- Affectation des laveurs.
- Gestion du programme journalier des laveurs.
- Modification des statuts des lavages.
- Encaissement espèces.
- Ouverture de caisse.
- Clôture de caisse.
- Enregistrement des dépenses.
- Consultation de l'historique de caisse.
- Consultation des historiques de lavage.
- Gestion des stocks.
- Consultation des rapports.
- Impression des reçus.
- Gestion des prestations, uniquement si OWNER l'autorise.
- Gestion des tarifs, uniquement si OWNER l'autorise.

## 5.3 Interdictions absolues pour MANAGER

Même lorsque OWNER accorde des permissions avancées, MANAGER ne peut jamais :

- Changer le plan d'abonnement.
- Modifier les tarifs d'abonnement.
- Renouveler ou annuler un abonnement.
- Valider une souscription.
- Créer une nouvelle station.
- Supprimer une station.
- Modifier les limites du plan.
- Modifier les permissions OWNER.
- Créer un autre OWNER.
- Promouvoir son compte en OWNER.
- Supprimer l'historique de caisse.
- Supprimer les écritures du grand livre.
- Supprimer l'historique des lavages.
- Modifier rétroactivement les commandes clôturées.
- Supprimer les historiques d'audit.
- Supprimer les comptes clients de l'entreprise.

Ces interdictions sont des règles de sécurité non configurables.

## 5.4 Matrice des permissions configurables

Créer un écran :

Paramètres > Utilisateurs > Gérant > Permissions.

Afficher des interrupteurs activables par OWNER.

| Permission                   | OWNER                  | MANAGER      |
| ---------------------------- | ---------------------- | ------------ |
| Consulter dashboard          | Oui                    | Configurable |
| Créer clients                | Oui                    | Configurable |
| Modifier clients             | Oui                    | Configurable |
| Créer véhicules              | Oui                    | Configurable |
| Créer commandes              | Oui                    | Configurable |
| Modifier commandes en cours  | Oui                    | Configurable |
| Affecter laveurs             | Oui                    | Configurable |
| Gérer planning               | Oui                    | Configurable |
| Ouvrir caisse                | Oui                    | Configurable |
| Encaisser espèces            | Oui                    | Configurable |
| Clôturer caisse              | Oui                    | Configurable |
| Consulter historique caisse  | Oui                    | Configurable |
| Consulter historique lavages | Oui                    | Configurable |
| Enregistrer dépenses         | Oui                    | Configurable |
| Gérer stocks                 | Oui                    | Configurable |
| Configurer prestations       | Oui                    | Configurable |
| Modifier les tarifs          | Oui                    | Configurable |
| Consulter rapports           | Oui                    | Configurable |
| Exporter rapports            | Oui                    | Configurable |
| Gérer employés               | Oui                    | Configurable |
| Gérer abonnements            | Oui                    | Non          |
| Modifier le plan             | Oui, demande seulement | Non          |
| Créer une station            | Oui, sous limites      | Non          |
| Supprimer historique         | Non                    | Non          |
| Accéder SuperAdmin           | Non                    | Non          |

Attention : certaines permissions OWNER peuvent être limitées à la consultation ou à la soumission de demandes. Le propriétaire d'une entreprise n'a aucun droit de modification des offres SaaS globales.

## 5.5 Sécurité des permissions

Créer un moteur RBAC dynamique.

Les permissions doivent être enregistrées dans PostgreSQL.

Créer :

- roles.
- permissions.
- user_roles.
- role_permissions.
- user_permission_overrides.
- permission_audit_logs.

Les autorisations effectives doivent être recalculées côté serveur.

Le frontend doit simplement refléter les droits renvoyés par le backend.

Prévoir une invalidation immédiate ou très rapide des permissions en cas de changement par OWNER.

Un utilisateur ne doit jamais pouvoir s'accorder lui-même une permission.

# 6. OFFRES COMMERCIALES : STARTER ET PRO

Tu dois concevoir deux offres simples, attractives et rentables pour le marché ivoirien.

Le but est de permettre aux petites stations de démarrer facilement et d'encourager les entreprises en croissance à passer au plan PRO.

Les limites doivent être centralisées dans un moteur d'entitlements.

Ne jamais disperser des conditions de plan dans les composants frontend.

## PLAN STARTER — 10 000 FCFA / MOIS

Positionnement marketing :

« Tout le nécessaire pour organiser et gérer efficacement votre station de lavage. »

Clientèle cible :

- Petites stations.
- Stations indépendantes.
- Entrepreneurs débutants.
- Une station avec une petite équipe.

Privilèges proposés :

| Fonctionnalité              | STARTER                   |
| --------------------------- | ------------------------- |
| Stations                    | 1                         |
| Comptes OWNER               | 1                         |
| Comptes MANAGER             | 1                         |
| Clients                     | Illimités                 |
| Véhicules                   | Illimités                 |
| Commandes                   | Illimitées                |
| Prestations                 | Configurables             |
| Catégories véhicules        | Configurables             |
| Caisse espèces              | Complète                  |
| Historique des caisses      | 90 jours dans l'interface |
| Historique lavages          | 12 mois dans l'interface  |
| Laveurs                     | Jusqu'à 5                 |
| Planning laveurs            | Essentiel                 |
| Stocks                      | Essentiel                 |
| Dépenses                    | Oui                       |
| Rapports                    | Essentiels                |
| Dashboard temps réel        | Oui                       |
| Export PDF                  | Oui                       |
| Comparatif multi-stations   | Non                       |
| Analytics avancés           | Non                       |
| Fidélisation clients        | Non                       |
| Gestion avancée commissions | Non                       |
| Support                     | Standard                  |

Les durées de consultation de l'interface ne signifient jamais suppression automatique des données.

Les archives restent soumises à la politique de conservation du SaaS.

## PLAN PRO — 20 000 FCFA / MOIS

Positionnement marketing :

« Pilotez votre station avec une vision complète de votre activité et développez votre rentabilité. »

Clientèle cible :

- Stations établies.
- Stations à forte fréquentation.
- Entrepreneurs avec plusieurs équipes.
- Entreprises en expansion.

Privilèges proposés :

| Fonctionnalité            | PRO           |
| ------------------------- | ------------- |
| Stations                  | Jusqu'à 3     |
| Comptes OWNER             | 1             |
| Comptes MANAGER           | Jusqu'à 5     |
| Clients                   | Illimités     |
| Véhicules                 | Illimités     |
| Commandes                 | Illimitées    |
| Prestations               | Configurables |
| Catégories véhicules      | Configurables |
| Caisse espèces            | Complète      |
| Historique des caisses    | Illimité      |
| Historique lavages        | Illimité      |
| Laveurs                   | Jusqu'à 20    |
| Planning avancé           | Oui           |
| Gestion des équipes       | Avancée       |
| Stocks                    | Avancé        |
| Dépenses                  | Avancées      |
| Rapports                  | Avancés       |
| Dashboard temps réel      | Oui           |
| Analytics avancés         | Oui           |
| Comparatif inter-stations | Oui           |
| Fidélisation clients      | Oui           |
| Commissions avancées      | Oui           |
| Export PDF/CSV            | Oui           |
| Analyse des performances  | Oui           |
| Support                   | Prioritaire   |

Les limites exactes doivent être administrables par le SuperAdmin.

Ne pas coder les limites directement dans les composants.

## 6.1 Stratégie marketing

Ne pas dévaloriser STARTER.

Il doit être réellement utile et permettre à une petite station de gérer son activité.

PRO doit donner une raison claire de monter en gamme.

Les éléments de conversion les plus importants :

- Comparaison des performances.
- Gestion multi-stations.
- Analyse avancée.
- Fidélisation.
- Productivité des équipes.
- Historique complet.
- Rapports avancés.

Afficher les avantages PRO dans l'application STARTER sans bloquer les données existantes.

Lorsqu'un utilisateur tente d'accéder à une fonctionnalité non comprise dans son plan :

Afficher une fenêtre d'upgrade expliquant :

- La fonctionnalité demandée.
- Son intérêt commercial.
- Le plan requis.
- Le nouveau tarif.
- La procédure pour demander l'évolution.

Aucun upgrade automatique payant.

La demande est transmise au SuperAdmin.

# 7. GESTION DES ABONNEMENTS ET VALIDATION

L'abonnement est administré par le SuperAdmin.

Créer les états suivants :

- DRAFT.
- PENDING_REVIEW.
- APPROVED.
- ACTIVE.
- EXPIRING_SOON.
- EXPIRED.
- SUSPENDED.
- REJECTED.
- CANCELLED.

## Parcours de souscription

1. L'entreprise demande un abonnement.
2. Elle sélectionne STARTER ou PRO.
3. Elle fournit ses informations.
4. Elle soumet sa demande.
5. La demande apparaît dans la console SuperAdmin.
6. Le SuperAdmin examine la demande.
7. Il valide ou refuse.
8. Il enregistre les informations de règlement manuel.
9. Il active l'abonnement si les conditions sont satisfaites.
10. Le propriétaire reçoit une notification.
11. L'espace client devient accessible selon les droits du plan.

Aucun compte client ne peut activer son propre abonnement en modifiant une requête.

## Renouvellement

OWNER peut soumettre une demande de renouvellement.

Le SuperAdmin peut :

- Vérifier le règlement.
- Prolonger la période.
- Changer le plan.
- Appliquer une remise exceptionnelle.
- Refuser la demande.
- Suspendre l'abonnement.

Prévoir un historique complet.

## Expiration

Prévoir :

- Rappel 7 jours avant.
- Rappel 3 jours avant.
- Rappel le jour d'expiration.
- Notification après expiration.

À expiration :

- Bloquer les opérations métier selon la politique d'accès.
- Autoriser la consultation des informations de facturation et le renouvellement.
- Conserver les données.
- Ne jamais supprimer automatiquement les commandes et écritures financières.

Prévoir une période de grâce configurable par le SuperAdmin.

## Upgrade et downgrade

Lorsqu'une entreprise passe de STARTER à PRO :

- Appliquer les nouveaux entitlements après validation.
- Autoriser la création des stations supplémentaires.
- Activer les fonctionnalités avancées.

Lorsqu'elle passe de PRO à STARTER :

- Ne jamais supprimer automatiquement les stations excédentaires.
- Bloquer les nouvelles créations au-delà des limites.
- Demander une résolution administrative des dépassements.
- Préserver l'accès en lecture aux historiques existants.
- Préserver les données financières.

# 8. CONSOLE SUPERADMIN — CENTRE DE COMMANDE DU SAAS

Créer une interface privée, indépendante et entièrement dédiée au propriétaire du SaaS.

Route :

/admin/dashboard

Aucun utilisateur client ne doit voir ni accéder à cette interface.

## 8.1 Dashboard global

Afficher :

- Nombre total d'entreprises.
- Comptes actifs.
- Comptes en attente.
- Comptes suspendus.
- Abonnements STARTER.
- Abonnements PRO.
- Abonnements expirés.
- Demandes de souscription.
- Renouvellements en attente.
- Chiffre d'affaires des abonnements.
- Évolution mensuelle.
- Tickets de dépannage ouverts.
- Temps moyen de résolution.

Distinguer le chiffre d'affaires du SaaS des chiffres d'affaires des stations clientes.

## 8.2 Gestion des entreprises

Créer :

/admin/tenants

Fonctionnalités :

- Liste des entreprises.
- Recherche.
- Filtres.
- Fiche entreprise.
- Informations du propriétaire.
- Date d'inscription.
- Plan.
- Statut.
- Nombre de stations.
- Nombre d'utilisateurs.
- Dernière activité.
- Date de fin d'abonnement.

Actions :

- Créer un compte.
- Modifier les informations administratives.
- Valider un compte.
- Activer.
- Suspendre.
- Réactiver.
- Renouveler.
- Changer de plan.
- Consulter l'historique.
- Archiver.
- Supprimer selon procédure sécurisée.

## 8.3 Gestion des demandes de souscription

Créer :

/admin/subscriptions/requests

Afficher :

- Entreprise.
- Contact.
- Plan demandé.
- Montant.
- Date de demande.
- Justificatif éventuel.
- Statut.

Actions :

- Valider.
- Refuser.
- Demander une correction.
- Enregistrer le règlement.
- Activer l'abonnement.

Chaque action doit être auditée.

## 8.4 Gestion des offres

Créer :

/admin/plans

Le SuperAdmin peut modifier :

- Prix STARTER.
- Prix PRO.
- Nombre maximal de stations.
- Nombre de managers.
- Nombre de laveurs.
- Fonctionnalités autorisées.
- Limites d'utilisation.
- Durée des périodes.
- Période de grâce.

Les modifications doivent être versionnées.

Les abonnements déjà payés doivent conserver leur historique tarifaire.

## 8.5 Suspension et suppression des comptes

La suspension doit être immédiate pour les opérations métier.

La réactivation doit restaurer les accès autorisés sans effacer les données.

Pour supprimer une entreprise :

1. Demander une confirmation renforcée.
2. Vérifier les obligations de conservation.
3. Préserver les écritures financières devant être conservées.
4. Archiver les données lorsque nécessaire.
5. Exécuter une suppression contrôlée uniquement lorsque juridiquement et techniquement autorisée.
6. Tracer l'opération.

Ne jamais utiliser une suppression en cascade qui efface silencieusement les écritures financières.

## 8.6 Support et dépannage

Créer un véritable module de support.

Routes :

/admin/support
/app/support

Les clients peuvent ouvrir des tickets contenant :

- Sujet.
- Description.
- Catégorie.
- Niveau de priorité.
- Capture d'écran facultative.
- Date.
- Statut.

Catégories :

- Problème de connexion.
- Caisse.
- Commandes.
- Stocks.
- Planning.
- Abonnement.
- Problème technique.
- Demande d'évolution.

Statuts :

- OPEN.
- IN_PROGRESS.
- WAITING_CLIENT.
- RESOLVED.
- CLOSED.

Le SuperAdmin peut :

- Répondre.
- Demander des précisions.
- Affecter une priorité.
- Suivre le ticket.
- Résoudre.
- Fermer.

Créer un historique de conversation.

## 8.7 Assistance administrative à distance

Prévoir un mode d'assistance sécurisé.

Le SuperAdmin peut consulter les informations techniques et administratives nécessaires au dépannage.

Toute intervention sur un compte client doit :

- Être autorisée par une procédure explicite.
- Être limitée dans le temps.
- Être journalisée.
- Afficher un indicateur d'intervention.
- Interdire les opérations financières sensibles sans autorisation appropriée.
- Permettre la révocation immédiate de l'accès.

Ne pas implémenter une connexion silencieuse aux comptes clients.

Préférer un accès temporaire et explicitement audité.

# 9. CONFIGURATION DES PRESTATIONS ET DES PRIX

Le propriétaire doit pouvoir configurer les prestations de sa station.

Créer :

Paramètres > Catalogue des prestations.

Chaque prestation contient :

- Identifiant.
- Nom.
- Description.
- Catégorie.
- Durée estimée.
- Prix par catégorie de véhicule.
- Commission éventuelle.
- Consommables associés.
- Statut actif/inactif.
- Ordre d'affichage.

Exemples de prestations :

- Lavage extérieur.
- Lavage intérieur.
- Lavage complet.
- Lavage moteur.
- Lavage châssis.
- Aspiration.
- Shampoing sièges.
- Nettoyage tapis.
- Cirage carrosserie.
- Polissage.
- Détailing.
- Désinfection habitacle.
- Nettoyage climatisation.
- Lustrage.

Permettre de créer des prestations personnalisées.

Permettre de combiner plusieurs prestations dans une commande.

Les tarifs doivent être configurables par catégorie de véhicule.

Toute modification future d'un tarif ne doit pas changer le montant des commandes historiques.

Enregistrer un snapshot des prix appliqués à chaque commande.

# 10. CATÉGORIES DE VÉHICULES

Créer :

Paramètres > Catégories de véhicules.

Catégories initiales :

- Moto.
- Tricycle.
- Berline.
- Citadine.
- SUV.
- 4x4.
- Pickup.
- Minicar.
- Minibus.
- Autocar.
- Camion.
- Véhicule utilitaire.

Le propriétaire peut :

- Ajouter une catégorie.
- Modifier son nom.
- Définir sa description.
- Définir un ordre.
- Associer des prix.
- Activer ou désactiver.

Interdire la suppression définitive d'une catégorie utilisée dans l'historique.

Une catégorie désactivée reste consultable dans les anciennes commandes.

# 11. GESTION DES STATIONS

OWNER peut créer des stations selon les limites de son abonnement.

STARTER : une station.

PRO : trois stations maximum dans la proposition initiale.

MANAGER : aucune création, suppression ou modification structurelle des stations.

Chaque station possède :

- Nom.
- Code.
- Commune.
- Adresse.
- Téléphone.
- Responsable.
- Statut.
- Horaires.
- Paramètres opérationnels.
- Catalogue de prix selon la stratégie de partage définie par OWNER.

Prévoir :

- Vue par station.
- Dashboard consolidé pour PRO.
- Caisse indépendante.
- Équipes indépendantes.
- Stocks indépendants.
- Planning indépendant.
- Historique indépendant.

# 12. ARCHITECTURE TECHNIQUE ET MIGRATION GO

Le backend métier doit être exclusivement en Go.

Stack à préserver ou consolider :

- Go 1.23 ou version compatible retenue après audit.
- Chi.
- pgx/v5.
- Supabase PostgreSQL.
- Supabase Auth.
- SQL et migrations versionnées.
- React.
- TypeScript.
- Vite.
- Tailwind CSS.
- Framer Motion.
- Recharts ou ECharts.
- PWA.

Le serveur Express ne doit plus porter de logique métier en production.

La migration doit être progressive.

Étapes :

1. Inventorier toutes les routes Express.
2. Associer chaque route à son service métier.
3. Implémenter les services Go équivalents.
4. Écrire les tests.
5. Basculer progressivement le frontend vers l'API Go.
6. Comparer les résultats.
7. Supprimer les routes Express métier après vérification complète.

Ne jamais laisser deux backends écrire simultanément dans les mêmes données métier sans stratégie de migration et de cohérence documentée.

Supprimer les simulations de rôles et les identités prédéfinies avant la mise en production.

# 13. MODÈLE DE DONNÉES SUPABASE

Auditer les migrations existantes avant d'ajouter les suivantes.

Prévoir les tables suivantes, en les adaptant aux structures déjà présentes :

IDENTITÉS :

- user_profiles
- tenants
- tenant_members
- roles
- permissions
- role_permissions
- user_permission_overrides

ORGANISATIONS :

- stations
- station_memberships
- station_settings

ABONNEMENTS :

- subscription_plans
- plan_versions
- plan_entitlements
- subscriptions
- subscription_requests
- subscription_payments
- subscription_events

MÉTIER :

- customers
- vehicles
- vehicle_categories
- service_categories
- services
- service_prices
- wash_orders
- wash_order_items
- washers
- washer_assignments
- work_shifts

FINANCES :

- cash_sessions
- cash_ledger_entries
- cash_expenses
- cash_refunds

SUPPORT :

- support_tickets
- support_messages
- support_attachments

SÉCURITÉ :

- audit_logs
- admin_audit_logs
- idempotency_records
- access_grants

Toutes les tables métier doivent être correctement rattachées au tenant et, lorsqu'approprié, à la station.

Utiliser des clés étrangères et des contraintes d'intégrité.

Ne jamais se contenter de filtrer par tenant dans le frontend.

## RLS

Activer RLS sur toutes les tables exposées aux clients.

Le SuperAdmin doit utiliser une voie d'administration distincte, avec des privilèges strictement contrôlés.

Les politiques doivent empêcher toute lecture ou écriture inter-tenant.

Les contextes tenant doivent être établis par le backend après authentification et validation des appartenances.

Ne pas utiliser un tenant_id fourni par le navigateur comme preuve d'autorisation.

Tester systématiquement les politiques RLS.

# 14. MOBILE FIRST — DIRECTIVE NON NÉGOCIABLE

ServLavAuto doit être conçu d'abord pour le smartphone.

Ne pas développer une interface desktop puis la réduire.

La conception doit partir de 320 pixels de largeur.

Priorités :

1. Smartphone.
2. Tablette.
3. Desktop.

## Navigation mobile

Créer une barre de navigation inférieure avec :

- Accueil.
- Lavages.
- Nouvelle commande.
- Caisse.
- Menu.

Le bouton Nouvelle commande doit être immédiatement accessible.

Adapter les menus aux permissions.

## Dashboard mobile

Afficher en priorité :

- CA du jour.
- Lavages en cours.
- Commandes en attente.
- Encaissements.
- Caisse active.
- Activité des laveurs.
- Alertes importantes.

Utiliser des cartes KPI compactes.

## Réception mobile

Créer un parcours progressif :

1. Client.
2. Véhicule.
3. Prestations.
4. Équipe.
5. Confirmation.

## Planning mobile

Créer une interface de planning des laveurs particulièrement intuitive.

Afficher :

- Employés disponibles.
- Employés affectés.
- Missions.
- Heures de début.
- Durées estimées.
- Progression.
- Retards éventuels.

Le gérant doit pouvoir organiser rapidement les équipes.

## Caisse mobile

Prévoir :

- Boutons tactiles.
- Montant à encaisser.
- Montant reçu.
- Monnaie à rendre.
- Historique.
- Billetage de clôture.
- Impression de reçu.

## Administration SuperAdmin mobile

La console SuperAdmin doit également être exploitable depuis un smartphone.

Prévoir des tableaux transformés en cartes, des filtres adaptés et des actions administratives accessibles.

## Design

- Mode sombre activé par défaut.
- Thème clair facultatif.
- Framer Motion.
- Transitions maîtrisées.
- Skeleton loaders.
- Feedback tactile.
- Animations réduites si préférences système.
- Zones tactiles d'au moins 44 pixels CSS.
- Respect des safe areas iOS.

## PWA

L'application doit être installable.

Le mode hors ligne ne doit jamais produire de faux encaissement.

Les mutations financières doivent nécessiter une validation réelle du backend.

# 15. LOGIQUE FINANCIÈRE ET HISTORIQUES

Conserver et renforcer le grand livre immuable déjà prévu.

Règles :

- FCFA en entiers.
- Pas de float pour les montants.
- Paiements clients en espèces uniquement.
- Écritures append-only.
- Remboursements compensatoires.
- Idempotence.
- Transactions PostgreSQL.
- Traçabilité.

OWNER et MANAGER peuvent consulter les historiques selon les permissions.

Aucun des deux ne peut supprimer les écritures validées.

Le SuperAdmin ne doit pas non plus pouvoir effacer silencieusement les historiques financiers.

Les demandes de correction doivent produire des opérations compensatoires auditables.

# 16. API À DÉVELOPPER

Conserver la convention API existante ou la faire évoluer de façon versionnée.

Exemples :

AUTH :

- POST /api/v1/auth/session
- GET /api/v1/auth/me

UTILISATEURS :

- GET /api/v1/members
- POST /api/v1/members
- PATCH /api/v1/members/{id}
- GET /api/v1/members/{id}/permissions
- PUT /api/v1/members/{id}/permissions

STATIONS :

- GET /api/v1/stations
- POST /api/v1/stations
- PATCH /api/v1/stations/{id}

PRESTATIONS :

- GET /api/v1/services
- POST /api/v1/services
- PATCH /api/v1/services/{id}
- GET /api/v1/vehicle-categories
- POST /api/v1/vehicle-categories

ABONNEMENTS CLIENTS :

- GET /api/v1/subscription
- POST /api/v1/subscription/requests
- POST /api/v1/subscription/renewal-requests
- POST /api/v1/subscription/upgrade-requests

SUPERADMIN :

- GET /api/v1/admin/overview
- GET /api/v1/admin/tenants
- POST /api/v1/admin/tenants
- PATCH /api/v1/admin/tenants/{id}/status
- GET /api/v1/admin/subscription-requests
- POST /api/v1/admin/subscription-requests/{id}/approve
- POST /api/v1/admin/subscription-requests/{id}/reject
- POST /api/v1/admin/subscriptions/{id}/renew
- PATCH /api/v1/admin/subscriptions/{id}/plan
- GET /api/v1/admin/plans
- PATCH /api/v1/admin/plans/{id}

SUPPORT :

- POST /api/v1/support/tickets
- GET /api/v1/support/tickets
- GET /api/v1/admin/support/tickets
- POST /api/v1/admin/support/tickets/{id}/messages

Toutes les routes doivent vérifier l'identité, le rôle, le tenant, les permissions et les entitlements nécessaires.

# 17. INTERFACES À CONSTRUIRE

ESPACE CLIENT :

/app/dashboard
/app/customers
/app/vehicles
/app/services
/app/vehicle-categories
/app/wash-orders
/app/planning
/app/washers
/app/cash
/app/cash/history
/app/expenses
/app/inventory
/app/reports
/app/members
/app/members/permissions
/app/subscription
/app/support
/app/settings

ESPACE SUPERADMIN :

/admin/dashboard
/admin/tenants
/admin/tenants/:id
/admin/subscription-requests
/admin/subscriptions
/admin/plans
/admin/support
/admin/audit
/admin/security
/admin/settings

Les routes doivent être protégées côté backend et frontend.

# 18. TESTS ET CRITÈRES D'ACCEPTATION

Créer une suite de tests automatisés.

## Tests OWNER / MANAGER

SCÉNARIO 1 :

OWNER crée un compte MANAGER.

Résultat : compte créé et rattaché à son entreprise.

SCÉNARIO 2 :

OWNER autorise MANAGER à créer des clients et gérer la caisse.

Résultat : permissions appliquées immédiatement.

SCÉNARIO 3 :

MANAGER tente de créer une station.

Résultat : HTTP 403.

SCÉNARIO 4 :

MANAGER tente de modifier l'abonnement.

Résultat : HTTP 403.

SCÉNARIO 5 :

MANAGER tente de supprimer une clôture de caisse.

Résultat : opération refusée.

SCÉNARIO 6 :

OWNER retire la permission d'encaissement.

Résultat : MANAGER ne peut plus encaisser.

## Tests abonnements

- Demande STARTER.
- Demande PRO.
- Validation SuperAdmin.
- Refus SuperAdmin.
- Renouvellement.
- Expiration.
- Suspension.
- Réactivation.
- Upgrade.
- Downgrade.
- Limites dépassées.
- Conservation des historiques.

## Tests SuperAdmin

- Un OWNER tente d'ouvrir /admin/dashboard.
- Un MANAGER tente d'appeler une API /admin.
- Un utilisateur modifie son rôle dans le navigateur.
- Un utilisateur modifie tenantId.
- Un utilisateur tente de suspendre un autre compte.
- Un utilisateur tente de valider sa propre souscription.

Tous ces accès non autorisés doivent échouer côté serveur.

## Tests multi-tenant

Créer deux entreprises indépendantes.

Vérifier qu'aucune donnée, station, commande, caisse ou notification ne traverse les frontières des tenants.

## Tests Mobile First

Tester :

- 320 px.
- 360 px.
- 390 px.
- 430 px.
- 768 px.
- 1024 px.
- 1440 px.

Aucun débordement horizontal injustifié.

Tous les parcours métier essentiels doivent fonctionner.

# 19. PHASAGE EXÉCUTION

Ne pas développer tout simultanément.

PHASE 0 — Audit réel du repository.

PHASE 1 — Authentification réelle et séparation des espaces.

PHASE 2 — Migration backend Express vers Go.

PHASE 3 — Modèle multi-tenant et sécurité RLS.

PHASE 4 — OWNER / MANAGER et permissions personnalisables.

PHASE 5 — Plans STARTER / PRO et entitlements.

PHASE 6 — SuperAdmin et gestion des souscriptions.

PHASE 7 — Catalogue des prestations et catégories véhicules.

PHASE 8 — Stations et gestion opérationnelle.

PHASE 9 — Caisse et historiques immuables.

PHASE 10 — Support et dépannage.

PHASE 11 — Expérience Mobile First et PWA.

PHASE 12 — Tests de sécurité, anti-régression et production.

À la fin de chaque phase :

- Compiler.
- Tester.
- Vérifier les migrations.
- Vérifier les permissions.
- Vérifier les interfaces.
- Vérifier les scénarios anti-régression.
- Documenter les résultats.
- Mettre à jour docs/implementation_status.md.

Ne jamais passer une phase critique en PASSED avec des tests en échec.

# 20. PROTECTION DE L'EXISTANT

Le projet possède déjà des fonctionnalités de caisse, de lavages, de stocks, de planning, d'analytics et de PWA.

Tu dois les préserver.

Ne jamais :

- Effacer les données de démonstration sans identifier leur rôle.
- Remplacer les fonctionnalités existantes par des écrans vides.
- Supprimer les tests existants.
- Réécrire les migrations historiques.
- Faire disparaître le grand livre.
- Supprimer les historiques de lavage.
- Modifier arbitrairement les prix historiques.
- Supprimer des modules sans analyse de dépendances.
- Introduire une deuxième logique métier contradictoire.

Créer des migrations correctives.

Maintenir la compatibilité pendant la transition du backend.

# 21. LIVRABLES OBLIGATOIRES

À la fin :

- Architecture technique actualisée.
- Matrice OWNER / MANAGER.
- Catalogue des permissions.
- Fiche commerciale STARTER / PRO.
- Modèle de données.
- Migrations Supabase.
- API Go.
- Console SuperAdmin.
- Gestion des abonnements.
- Module de support.
- Catalogue des prestations.
- Catégories véhicules.
- Design System Mobile First.
- PWA installable.
- Tests unitaires.
- Tests d'intégration.
- Tests E2E.
- Rapport de sécurité.
- Documentation de déploiement.

Créer un rapport final :

docs/reports/servlavauto_saas_delivery_report.md

# 22. ORDRE DE MISSION IMMÉDIAT

Commence maintenant par examiner le repository ServLavAuto.

Ne commence pas par refaire le design.

Commence par vérifier l'architecture réelle, les risques de sécurité et les fonctionnalités existantes.

Ensuite, construis une feuille de route adaptée aux fichiers réels.

La priorité absolue est de mettre en place :

1. Une authentification fiable.
2. Une séparation stricte entre SuperAdmin et comptes clients.
3. Les rôles OWNER et MANAGER.
4. Les permissions personnalisables par OWNER.
5. Les plans STARTER à 10 000 FCFA et PRO à 20 000 FCFA.
6. Le workflow de souscription validé par le SuperAdmin.
7. La gestion des prestations et catégories de véhicules.
8. Une expérience Mobile First exceptionnelle.

Ne considère jamais une interface visuellement terminée comme une fonctionnalité techniquement terminée.

Je veux un produit réellement fonctionnel, sécurisé, commercialisable et évolutif.

Mes recommandations stratégiques sur les deux plans
Je retiendrais cette répartition commerciale comme configuration de lancement.
STARTER
Petites stations

10 000 FCFA / mois
Une station, un gérant, cinq laveurs. Tout le nécessaire pour gérer les opérations quotidiennes.

- Caisse espèces et clôture.
- Clients et véhicules illimités.
- Gestion des lavages.
- Planning essentiel.
- Prestations et tarifs personnalisés.
- Stocks essentiels.
- Tableau de bord.

PRO
Offre recommandée

20 000 FCFA / mois
Jusqu'à trois stations et cinq gérants. Pour les entreprises qui veulent développer et piloter leur activité.

- Toutes les fonctionnalités STARTER.
- Trois stations maximum.
- Cinq gérants maximum.
- Vingt laveurs maximum.
- Analyses avancées.
- Comparaison des stations.
- Fidélisation clients.
- Gestion avancée des commissions.
- Exports PDF et CSV.
- Support prioritaire.

Mon conseil commercial : ne limite pas artificiellement les clients et les lavages. Le client doit avoir envie de conserver son abonnement parce que le logiciel lui apporte de la valeur, pas parce qu'il risque de perdre l'accès à ses données.

Trois décisions de conception particulièrement importantes

1. OWNER contrôle son entreprise, pas le SaaS. Il peut gérer son catalogue, ses tarifs de lavage, ses employés et ses permissions, mais pas les paramètres commerciaux de ServLavAuto.

2. MANAGER est configurable, mais encadré. Le propriétaire peut lui donner davantage de responsabilités opérationnelles sans jamais lui accorder les pouvoirs sensibles réservés à OWNER.

3. Le SuperAdmin doit rester maître de la plateforme. Suspension, réactivation, renouvellement, dépannage, validation des souscriptions et gestion des plans sont centralisés dans son espace privé.

Une dernière recommandation : conserve les historiques financiers et opérationnels même après la résiliation d'un abonnement. Cela protège la confiance des entreprises clientes et la crédibilité commerciale de ServLavAuto.

**SERVLAVAUTO doit devenir une véritable plateforme SaaS de gestion des stations de lavage automobile en Côte d'Ivoire, administrée exclusivement par son SuperAdmin et exploitée quotidiennement par les propriétaires et gérants des stations clientes.**
