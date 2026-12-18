# Feuille de route progressive

1. Terminer l'inventaire de phase 0 : comparer les routes et contrats à `28062c8^`, les migrations et le schéma, les cycles et les tests ; disposer d'une base PostgreSQL de test isolée, sans toucher aux données de production.
2. Réparer la compilation de l'application : caractériser les parcours et comparer l'ancienne `App.tsx` aux modifications API/auth/UI de `28062c8`, puis restaurer progressivement les comportements avec tests. Ne pas déclarer la baseline verte avant build et typechecks effectifs.
3. Vérifier auth, RBAC, isolation et branches de services réels avant exposition. Remplacer les réponses fictives par des opérations persistantes ou des erreurs explicites, avec tests de contrat et de sécurité.
4. Traiter la caisse de bout en bout : caractérisation historique, espèces/FCFA, ledger transactionnel, idempotence, tests d'intégration, puis découpage UI et validation avant les stocks. Ne pas faire de migration distante sans autorisation.
5. Découper progressivement API et composants par domaine ; conserver les exports de `src/lib/api.ts` comme façade de compatibilité. Réduire les plafonds de taille après chaque lot validé.
6. Continuer domaine par domaine (stocks, planning, etc.), puis PWA/offline et stabilisation. Les tests mocks seuls ne suffisent pas à valider la persistance ni les parcours métier.

## Lot de sécurisation tickets — 17 décembre 2026

- Comparaison expérimentale de `src/App.tsx` avec `28062c8^` : la version historique complète entraîne des incompatibilités (contrats auth, caisse, modal ticket et paramètres) et contient un mode démo. L'expérience a été annulée ; l'application demeure invalide et sa restauration nécessite un lot dédié. L'ancienne modal comportait notamment plaque, modèle, téléphone, options, baie et laveur, absents de la modal actuelle : ne pas les perdre lors de la réconciliation.
- `POST /api/v1/tickets` ne renvoie plus l'ID fixe `ticket-123` ni un faux 201 ; les requêtes autorisées répondent 503 `TICKETS_UNAVAILABLE`, en attendant une implémentation persistante vérifiée. Auth, permissions et refus de station étrangère restent en place. C'est une indisponibilité intentionnelle plutôt qu'une fausse confirmation.
- Tests ajoutés pour la réponse indisponible avec ou sans corps exploitable, l'absence d'appel à une transaction, l'authentification et l'isolation tenant ; le test qui prétendait vérifier une erreur de transaction a été corrigé pour refléter le comportement réel.
- Le service transactionnel existant n'est **pas** branché : il faut d'abord vérifier notamment le périmètre tenant du forfait, le contrôle des prix/catégories et l'idempotence (empreinte de la requête et rollback des échecs), avec PostgreSQL réel. Aucun schéma ou donnée ne sont modifiés.
- Validation : typecheck, build et 40 tests backend réussis ; tests et contrôle de taille réussis. La compilation frontend reste bloquée sur `App.tsx` ; aucun parcours ERP complet n'est validé.

## Lot préparatoire interface/auth — 17 décembre 2026

- `src/stores/useAuthStore.ts`, introduit lors de la migration précédente, utilisait des imports inexistants, des données de rafraîchissement fictives et ne restituait pas correctement l'état de connexion. Les types viennent désormais de leurs modules publics, l'initialisation appelle réellement `authConfig` et `restoreAuth` et le rafraîchissement utilise `fetchWorkspace`/`fetchAnalyticsOverview`. Une erreur d'authentification reste explicite, sans session démo. Le résultat d'un ancien rafraîchissement est ignoré côté état après changement de session/périmètre ou démontage.
- `src/stores/authBootstrap.ts` isole la règle de démarrage : pas de restauration de session si le fournisseur n'est pas configuré ou si un callback d'authentification est en attente. Les trois tests unitaires couvrent restauration, effacement et erreur du fournisseur avec doubles.
- Ce hook est **préparatoire et non intégré** à l'interface : `App.tsx` reste syntaxiquement invalide, `useDataStore.ts` contient encore des stubs, et des différences subsistent entre les contrats de la fenêtre ticket historique et actuelle. Ne pas considérer l'authentification ou le chargement comme validés de bout en bout. Les routes d'authentification et workspace utilisées doivent être réconciliées avec le backend ; aucune connexion Neon réelle n'a été testée. L'invalidation côté état ne garantit pas à elle seule l'annulation réseau ou l'isolation du cache.
- Validation : typecheck ciblé des deux modules avec TypeScript, build et typecheck backend, 43 tests backend (dont les trois tests du démarrage), contrôle de taille. Aucun test de composant ni parcours navigateur n'a encore été exécuté.

## Lot caisse frontend — 17 décembre 2026

- `CashRegisterView.tsx` déclarait la prop `onOpenNewTicket` et l'utilisait, mais omettait de l'extraire des props : défaut TypeScript et bouton inopérant. La prop est maintenant reliée sans changer le contrat public. Le champ de fond initial dispose d'un nom accessible.
- Types et constantes de caisse ont été déplacés dans `cashRegisterContract.ts` sans changer leurs valeurs. Le fichier de vue passe de 1 073 à 1 020 lignes physiques ; il reste trop volumineux et son plafond CI a été abaissé. Aucun fichier n'a été supprimé.
- Ajout de Vitest, jsdom et Testing Library pour des tests React isolés, exécutés dans la CI avant le typecheck. Quatre tests couvrent le clic de navigation, l'ouverture avec fond et clé d'idempotence, l'affichage d'une erreur, et le blocage de l'ouverture hors ligne. Typecheck ciblé de la vue et du test, 43 tests backend et contrôle de taille réussis. Les callbacks sont simulés : cela ne prouve ni persistance, ni idempotence serveur, ni fonctionnement en navigateur réel.
- `App.tsx` reste invalide et ne raccorde pas encore cette vue. Aucun parcours complet ni fonctionnalité financière n'est déclaré opérationnel. Prochaine étape : caractériser et réconcilier le contrat de création de ticket avant de raccorder la navigation restaurée.

## Lot contrat du formulaire ticket — 17 décembre 2026

- `NewTicketModal.tsx` conserve l'import public et choisit le formulaire rapide existant (`ctx`, `onSuccess`) ou le contrat de commande historique (`onSubmit`, baie et formule par défaut). Aucune conversion silencieuse du payload historique vers le contrat réduit du ticket rapide.
- Le formulaire historique est repris de `28062c8^` et séparé en état, champs véhicule/client, prestations et fenêtre. Il rétablit notamment modèle, téléphone, options, affectations et estimation fidélité. Le formulaire rapide conserve son appel API et ses champs. La façade passe de 242 à 9 lignes ; les nouveaux fichiers sont entre 21 et 210 lignes. L'ancienne entrée de dette est retirée du plafond transitoire.
- Tests React : soumission historique complète, réessai avec la même clé, fidélité, téléphone invalide, blocage hors ligne et contrat rapide avec API simulée. Ensemble : 9 tests frontend et 43 backend réussis ; typecheck ciblé et contrôle de taille réussis. Aucun test ne prouve l'idempotence serveur ou la persistance.
- Limites : la route historique `/api/v1/app/orders` n'est pas enregistrée par le backend actuel, la route rapide renvoie intentionnellement 503 et `App.tsx` demeure syntaxiquement invalide. Les formulaires ne sont donc pas encore raccordés à un parcours ERP utilisable. L'idempotence historique dépend du serveur et une modification du formulaire entre deux essais avec la même clé reste à traiter lors de l'implémentation du contrat serveur. Aucune migration exécutée.

## Réparation de `App.tsx` — 17 décembre 2026

- La version initiale de 149 lignes était tronquée ; la dernière version complète de `28062c8^` (1 606 lignes) a été reprise puis adaptée au hook d'authentification et aux contrats actuels. Les écrans, navigation, modales et callbacks historiques sont conservés comme base, sans réintroduire le faux mode démo ni les sélecteurs de rôle fictifs. Le bouton de ticket de caisse est raccordé.
- Une session non SUPERADMIN ne monte plus la console ; `/console` reste disponible pour la connexion avant authentification. Une réponse de mutation sans workspace valide est signalée comme erreur au lieu de fermer silencieusement la modale sur un faux succès. Ces protections frontend ne remplacent pas le RBAC serveur.
- La restauration réintroduit temporairement un monolithe de **1 300 lignes**, bien au-delà de la limite absolue de 220 : cette dette exceptionnelle est documentée et plafonnée dans le contrôle CI, à découper ensuite par responsabilités sans perte de parcours. Aucun fichier métier n'a été supprimé.
- Validation : `npm run typecheck`, `npm test` (13 tests frontend, 43 backend) et `npm run build` réussis ; tests UI avec mocks pour chargement, connexion, erreur de données et refus console. Le build signale des bundles volumineux et une future incompatibilité de configuration Vite native.
- Les tests n'utilisent pas Neon ou un navigateur réel. Les routes de connexion/workspace et commandes ne sont pas toutes implémentées dans le backend actuel, la création de tickets reste en 503, d'autres routes renvoient des données fictives ; **l'ERP ne doit pas être considéré prêt pour la production**.

## Phase 1 — consolidation des stores

- Objectif : supprimer les réponses fictives de `useDataStore` et disposer d'une seule instance de l'état workspace/analytics dans l'application. `useAuthStore` possède désormais l'instance de `useDataStore` ; `App.tsx` consomme les alertes issues de cette même instance plutôt que d'initialiser son propre hook d'alertes.
- `refreshWorkspace` appelle `fetchWorkspace` avec un `SessionContext` typé et expose les erreurs au lieu d'annoncer un succès avec `null`. Les réponses plus anciennes ne remplacent pas l'état après un rafraîchissement plus récent ou un démontage. Les alertes proviennent de `useStockAlerts`, non d'objets et fonctions factices. La fonction `setStockAlerts`, qui ne modifiait qu'un état simulé, a été retirée après recherche des consommateurs : aucun usage restant dans le dépôt. Aucun fichier supprimé.
- Tests de hooks avec doubles : chargement, erreur, mutation rejetée, réponses concurrentes, restauration de session, indisponibilité des analytics, expiration et changement de station. 20 tests frontend et 43 backend réussis ; typechecks, builds et contrôle des lignes réussis ; `npm audit --prefix backend-node` : 0 vulnérabilité.
- Limites : tests sans Neon ni navigateur réel ; les routes auth/workspace ne sont pas toutes disponibles côté serveur. Les réponses obsolètes sont ignorées pour l'état React, mais l'appel API peut encore écrire son cache avant ce contrôle : isolation/annulation réseau et cache doivent être auditées avant validation multi-tenant. `App.tsx` reste exceptionnellement long (1 297 lignes), et la phase 1 n'est pas terminée. Aucune migration exécutée.

## Découpage contrôlé d’`App.tsx` — lot 1

- Périmètre : présentation de la console SuperAdmin, modale de création de station et notifications flottantes de stock. Les états, permissions, appels réseau et gestionnaires restent orchestrés par `App.tsx` ; aucun contrat API ni règle métier n'a été modifié.
- Fichiers créés : `src/components/app/AdminSpace.tsx` (57 lignes), `NewStationModal.tsx` (96), `StockAlertToasts.tsx` (81). Aucun fichier supprimé. `App.tsx` : 1 297 → 1 130 lignes ; plafond CI abaissé à 1 130.
- Avant extraction, tests de caractérisation ajoutés pour la conservation de la saisie station après fermeture, les actions d'alerte et la console SuperAdmin autorisée. Ils passent après extraction, ainsi que les tests existants d'accès refusé. Ces tests UI utilisent des doubles et ne valident pas l'accès serveur ou la persistance.
- Validation : `npm run typecheck`, `npm test` (23 frontend et 43 backend), `npm run build`, `npm run test:lines`, `npm run check:lines` et `git diff --check` réussis. Vite signale toujours le chargeur natif et des bundles volumineux.
- Reste : `App.tsx` dépasse encore largement 220 lignes ; continuer son découpage et ses tests avant les phases suivantes. Aucun accès à Neon, aucune migration, aucun déploiement.

## Découpage contrôlé d’`App.tsx` — lot 2

- Fenêtres de commande desktop/mobile, encaissement espèces et aperçu du reçu regroupées dans `src/components/app/modals/BusinessModals.tsx` (102 lignes). Les requêtes, la file hors ligne, les états et la gestion des erreurs restent contrôlés par `App.tsx` ; aucun endpoint ni contrat public n'est modifié.
- `App.tsx` : 1 130 → 1 068 lignes physiques ; plafond CI abaissé. Aucun fichier supprimé. Le nouveau sous-dossier sépare les fenêtres métier des autres composants applicatifs.
- Caractérisation avant/après : ouverture/fermeture des fenêtres depuis la caisse. Tests complémentaires avec doubles pour les commandes desktop/mobile, les clés et callbacks d'encaissement/file hors ligne, le contexte station et l'absence de fenêtres sans workspace.
- Validation : typechecks, 27 tests frontend, 43 tests backend, builds, tests du contrôleur de taille et `git diff --check` réussis. Les tests simulés ne valident pas la persistance, les paiements ou la synchronisation réelle ; aucun accès à Neon. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Reste : `App.tsx` dépasse 220 lignes. Continuer son découpage et diminuer le plafond avant de passer aux phases suivantes.

## Découpage contrôlé d’`App.tsx` — lot 3

- Navigation organisée dans `src/components/app/navigation/` : éléments de navigation et type dans `navItems.ts` (30 lignes), panneau mobile dans `MobileMenu.tsx` (128 lignes). L'état du panneau, le changement de station, la session et les opérations restent pilotés par `App.tsx`. Aucun ancien fichier ni import public n'a été supprimé.
- `App.tsx` : 1 068 → 938 lignes physiques ; plafond CI abaissé. Les nouveaux fichiers respectent 220 lignes.
- Avant et après extraction : test UI de l'ouverture, du changement de station, de la navigation et de la fermeture du menu. Tests complémentaires : callbacks du thème et de déconnexion et affichage conditionnel du badge. Ces tests utilisent des doubles et ne démontrent ni changement de station réel, ni permissions serveur, ni déconnexion distante.
- Validation : typechecks, 30 tests frontend, 43 tests backend, builds, tests du contrôleur de taille, contrôle du plafond et `git diff --check` réussis. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Reste : poursuivre le découpage d'`App.tsx` et diminuer son plafond vers 220 lignes avant les phases suivantes. Aucune migration distante ni déploiement.

## Découpage contrôlé d’`App.tsx` — lot 4

- Barre latérale desktop extraite dans `src/components/app/navigation/DesktopSidebar.tsx` (175 lignes), à côté de la navigation mobile. La session, le choix de station, les états et actions restent gérés par `App.tsx`. Aucun fichier public existant n'a été supprimé et aucun contrat API modifié.
- `App.tsx` : 938 → 794 lignes physiques ; plafond CI abaissé. Avant puis après extraction : caractérisation de la navigation, de la station, du rôle et du badge ; tests complémentaires des callbacks, de la création de station hors ligne et du badge conditionnel.
- Validation : typechecks, 33 tests frontend, 43 tests backend, builds, tests et contrôle de taille, `git diff --check` réussis. Les tests UI emploient des doubles : ils ne prouvent pas le changement réel de station, les autorisations serveur ou la déconnexion distante. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Reste : poursuivre le découpage d'`App.tsx` sous 220 lignes avant les phases suivantes ; aucune migration distante ni déploiement.

## Découpage contrôlé d’`App.tsx` — lot 5

- En-tête extrait dans `src/components/app/navigation/AppHeader.tsx` (71 lignes), auprès des éléments de navigation. Les actions et états restent contrôlés par `App.tsx` ; aucun ancien import public ou endpoint n'a été modifié.
- `App.tsx` : 794 → 742 lignes physiques ; plafond CI abaissé. Avant et après extraction, tests de caractérisation de l'affichage de station, de l'ouverture d'une commande et de la désactivation pour entreprise suspendue. Tests complémentaires des callbacks, des conditions hors ligne/sans workspace et du masquage dans la console SuperAdmin.
- Validation : typechecks, 38 tests frontend, 43 tests backend, builds, tests et contrôle de taille et `git diff --check` réussis. Les tests UI utilisent des doubles et ne prouvent ni les permissions serveur ni la création réelle d'une commande. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Reste : poursuivre le découpage d'`App.tsx` vers 220 lignes avant les phases suivantes ; aucune migration distante ni déploiement.

## Découpage contrôlé d’`App.tsx` — lot 6

- Retours utilisateur regroupés dans `src/components/app/feedback/` : `WorkspaceNotices.tsx` (56 lignes) et `WorkspaceLoadState.tsx` (66 lignes). Les états, la relance du chargement et les actions restent dans `App.tsx`. Aucun endpoint ou import public existant n'est modifié.
- `App.tsx` : 742 → 658 lignes physiques ; plafond CI abaissé. Avant puis après extraction : caractérisation du chargement, de la fermeture d'erreur et de la relance avec contexte. Tests complémentaires du message de suspension, des notifications SMS et de la transition animée chargement/erreur.
- Validation : typechecks, 42 tests frontend, 43 tests backend, builds, tests et contrôle de taille et `git diff --check` réussis. Les tests UI utilisent des doubles et ne valident ni réseau réel ni livraison SMS. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Reste : poursuivre le découpage d'`App.tsx` vers 220 lignes avant les phases suivantes ; aucune migration distante ni déploiement.

## Découpage contrôlé d’`App.tsx` — lot 7

- Orientation entre caisse desktop et mobile regroupée dans `src/components/app/cash/CashWorkspace.tsx` (21 lignes). Les opérations API, gestionnaires de mutation et états restent pilotés par `App.tsx` ; `CashRegisterView.tsx`, `MobileCashRegister.tsx` et les imports API existants restent disponibles.
- `App.tsx` : 658 → 623 lignes ; plafond CI abaissé. Avant puis après extraction : tests d'ouverture de commande et d'encaissement desktop et de sélection de caisse mobile avec rôle et file. Tests complémentaires : transmission des montants, charges utiles, clés et callbacks d'ouverture, dépense, remboursement, clôture, encaissement et reçu sur les deux variantes.
- Validation : typechecks, 45 tests frontend, 43 tests backend, builds, tests et contrôle de taille et `git diff --check` réussis. Les composants de caisse sont simulés dans les nouveaux tests de transmission : aucune preuve de persistance, de paiement réel ou d'idempotence serveur. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Reste : poursuivre le découpage d'`App.tsx` vers 220 lignes avant les phases suivantes ; la caisse elle-même reste une dette de taille et de validation métier. Aucune migration distante ni déploiement.

## Découpage contrôlé d’`App.tsx` — lot 8

- État visuel (thème, largeur mobile et direction des transitions) déplacé dans `src/components/app/hooks/useAppDisplay.ts` (40 lignes). Authentification, données et opérations métier restent inchangées ; aucun import public ni endpoint n'a été supprimé.
- `App.tsx` : 623 → 589 lignes ; plafond CI abaissé. Tests existants de navigation et de caisse mobile réussis après extraction ; trois tests complémentaires vérifient persistance du thème, seuil mobile et nettoyage de l'écouteur, et sens des transitions.
- Validation : typechecks, 48 tests frontend, 43 tests backend, builds, tests et contrôle de taille et `git diff --check` réussis. Les tests utilisent jsdom ; les rendus et animations n'ont pas été vérifiés sur appareils réels. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Reste : poursuivre le découpage d'`App.tsx` vers 220 lignes avant les phases suivantes. Aucune migration distante ni déploiement.

## Découpage contrôlé d’`App.tsx` — lot 9

- État et soumission du formulaire de création de station regroupés dans `src/components/app/stations/useNewStation.ts` (30 lignes). La modale et la façade API existantes sont conservées ; la mutation et ses erreurs restent contrôlées par `App.tsx`. Les changements de tenant et de station n'ont pas été déplacés ni modifiés.
- `App.tsx` : 589 → 570 lignes ; plafond CI abaissé. Tests de caractérisation avant et après extraction : champs nettoyés et réinitialisation après succès, conservation de la saisie après erreur. Test complémentaire : refus d'un champ ne contenant que des espaces.
- Validation : typechecks, 51 tests frontend, 43 tests backend, builds, tests et contrôle de taille et `git diff --check` réussis. Les appels API sont simulés : la création effective et l'isolation multi-tenant ne sont pas démontrées. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Reste : poursuivre le découpage d'`App.tsx` vers 220 lignes avant les phases suivantes ; aucune migration distante ni déploiement.

## Découpage contrôlé d’`App.tsx` — lot 10

- Exécution et validation des mutations workspace isolées dans `src/components/app/workspace/createWorkspaceMutation.ts` (39 lignes). Les appelants restent dans `App.tsx` et `src/lib/api.ts` reste la façade ; le contrat de rejet et le traitement analytics sont inchangés.
- `App.tsx` : 570 → 547 lignes ; plafond CI abaissé. Tests de caractérisation avant et après extraction sur réponse incomplète et échec analytics après écriture. Tests complémentaires : périmètres station/toutes stations, transmission de l'erreur originale et erreur non typée.
- Validation : typechecks, 57 tests frontend, 43 tests backend, builds, tests et contrôle de taille et `git diff --check` réussis. Tests avec doubles : ni paiement, ni persistance, ni idempotence réelle ne sont démontrés. Avertissements Vite sur les bundles et le chargeur natif inchangés.
- Risque antérieur conservé : cette orchestration ne protège pas les mises à jour du workspace/analytics contre une mutation résolue après changement de session ou station. Le cache API présente aussi un risque de réponse périmée. À traiter et tester explicitement avant de conclure à l'isolation multi-tenant ; ce lot n'ajoute aucune garantie de concurrence.
- Reste : poursuivre le découpage d'`App.tsx` vers 220 lignes avant les phases suivantes ; aucune migration distante ni déploiement.
