# Matrice de préservation initiale

Présence de code ≠ fonctionnement vérifié. La route de création de ticket est désormais explicitement indisponible tant que la persistance n’est pas vérifiée ; les autres fonctionnalités métier n’ont pas été modifiées.

| Domaine | État observé | Validation nécessaire |
|---|---|---|
| Application, navigation, connexion | Interface principale invalide à la compilation | Restaurer les parcours en comparant l'historique et les contrats courants ; tester connexion et navigation |
| Tickets | Route Node répond 503 au lieu de confirmer un ticket fictif ; service transactionnel séparé non branché | Brancher et tester transaction, idempotence, isolation et contrats existants |
| Caisse, paiements espèces, remboursements, clôtures | UI présente ; service backend fictif non branché | Contrats Go, ledger, transactions et tests PostgreSQL ; aucun paiement supplémentaire |
| Analytics, snapshot | Routes actuelles renvoient des données fictives | Réconcilier avec les services réels, tester agrégats et isolation |
| Clients, tarifs, stocks, planning, laveurs | Composants et services présents ; routes et persistance non démontrées | Inventorier les consommateurs puis tester chaque domaine isolément |
| Auth, RBAC, multi-tenant | Tests unitaires présents ; intégration réelle non vérifiée | Vérifier Neon Auth et accès inter-tenant/station en base de test |
| Offline, PWA, reçus, administration | Code présent ; parcours non vérifiés | Tests de synchronisation, conflits, impression et permissions |

Référence historique complémentaire : `docs/modernization/FEATURE_PARITY_MATRIX.md`, à recouper avec le code actuel et `git show 28062c8^:<chemin>`.
