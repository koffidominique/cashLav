# Matrice initiale de parité fonctionnelle

Statut établi par présence de code/UI/API, pas par recette utilisateur ni accès production. Les futures implémentations sont des cibles Node.js/TypeScript; aucune migration métier n'est déclarée achevée.

| Fonctionnalité constatée | État initial selon inspection | Cible / adaptation | Validation requise |
|---|---|---|---|
| Dashboard, graphiques, analytics, SSE | Présent | `analytics`, workspace/events | Agrégats, accès tenant, flux sans bearer query |
| Tickets/orders et statut | Présent | `tickets` + synchronisation | Création, transition, idempotence, montant |
| Stations et baies | Présent | `stations`, `washing-bays` | Isolation tenant/station |
| Laveurs, rôles/paie | Présent | `washers`, cash/ledger | Payout atomique et audit |
| Clients, fidélité, véhicules | Présent | `customers`, `vehicles` | Unicité/import/contrats frontend |
| Services, catégories, forfaits/tarifs | Présent | `services`, `packages` | Prix FCFA et compatibilité |
| Caisse, session, encaissement/remboursement | Présent, critique | `cash`, transactions Postgres | Double encaissement, audit, idempotence |
| Dépenses, versements, clôtures/Z, historique/ledger | UI/API présente; DDL complet à confirmer | `expenses`, `ledger`, `cash` | Atomicité, historique non modifiable |
| Inventaire, restock/consommation/seuils | Présent | `inventory` | Mouvements, concurrence, tenant |
| Membres, rôles, permissions | Présent, backend auth/RBAC à sécuriser | `users`, `members`, `roles`, `permissions` | OWNER/MANAGER/CASHIER, révocation live |
| Abonnements, superadmin, support | Présent | `subscriptions`, `superadmin` | Restrictions de périmètre |
| SMS | Présent | `notifications` | Secrets provider, journalisation |
| Planning, absences/rotation | Présent | `planning` | Droits et conflits de planning |
| PWA/service worker | Présent (`vite-plugin-pwa`, artefacts dev-dist) | Préserver et revalider | Cache API/auth, offline install |
| File IndexedDB cash | Présent v1 | Controlled Offline | Compatibilité, userId, quarantaine, conflits persistants |
| Impression/PDF/reçus | Présent via composants et jsPDF | Frontend conservé | Recette reçu thermique/PDF |
| Mobile/tablette | Écrans dédiés présents | Frontend React conservé | Parcours responsive caisse/ticket |
| Auth Neon | Pas intégrée de façon sûre dans l'état inspecté; endpoints Go démo | Neon Auth + `jose` + memberships DB | Tests cryptographiques et restauration |
| Gestion inscription/récupération | API Go présente mais réponses fictives/incomplètes | Flux Neon Auth officiellement configuré | Tests fournisseur en environnement de test |

Classification: majoritairement « fonctionnelle à préserver » sur la présence métier; authentification « défectueuse à remplacer »; offline « partiel à améliorer »; schéma incomplet « à inventorier ». L'obsolescence n'est prononcée pour aucun domaine métier. Le backend Go ne peut être retiré qu'après matrice de parité verte.
