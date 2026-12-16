# Modèle métier cible & reliement des écrans

> Decision record — WashFlow / IvoireWash ERP v2.0 (décembre 2026)

## 1. Choix du modèle métier cible

Le projet vivait avec **deux représentations partiellement redondantes** du lavage :

| Représentation | Tables | Rôle historique |
| --- | --- | --- |
| Ticket opérationnel | `wash_tickets` (+ `customers_loyalty`) | Pilotage temps réel de la station : baies, statuts, caisse, SMS, fidélité |
| Modèle métier riche (migration 007) | `customers`, `vehicles`, `vehicle_categories`, `service_categories`, `services`, `service_prices`, `wash_orders`, `wash_order_items`, `washer_assignments` | Catalogue, CRM entreprise et historique canonique |

**Décision : le modèle métier cible est le modèle riche 007 (`wash_orders` canonique), avec `wash_tickets` conservé comme table de pilotage opérationnel temps réel.** Concrètement :

1. **`wash_orders` est la vue canonique** du lavage (client + véhicule + prestation reliés, snapshot de prix, statut, baie, laveur). C'est la table interrogée par `GET /api/v1/app/wash-orders` et alimentée par toute création de commande.
2. **`wash_tickets` reste la table de pilotage temps réel** par station (grand livre caisse, transitions de statut via `POST /orders/{id}/status`, SMS). **Chaque ticket crée automatiquement son enregistrement `wash_orders` miroir** via `mirrorOrderSQL` (backend-go/internal/handlers/features.go), qui relie `customer_id`, `vehicle_id` et `service_id` dès que la plaque/service est connu du CRM.
3. **Le CRM entreprise est porté par `customers` / `vehicles`** (relations 1-N via `vehicles.customer_id`), et la fidélité 10ᵉ lavage offert reste agrégée dans `customers_loyalty` (clé `license_plate`, alimentée à l'encaissement si `allowLoyaltyCRM`).
4. **Les prix sont snapshotés** dans la commande au moment de la création (`base_price_fcfa`, `options_price_fcfa`, `discount_fcfa`, `total_fcfa` en entiers FCFA) : toute modification ultérieure d'un tarif (`service_prices`) n'affecte jamais l'historique.

### Diagramme de relations (cible)

```
tenants ─┬─ stations ─┬─ wash_bays
         │            ├─ washers ──── washer_assignments ──┐
         │            └─ wash_tickets (pilotage temps réel)│
         ├─ customers ── vehicles ── vehicle_categories    │
         ├─ service_categories ── services ── service_prices
         │                            │                    │
         └─ wash_orders ◄─────────────┘────────────────────┘
              ├─ wash_order_items (options/prestations combinées)
              └─ customer_id / vehicle_id / service_id (FK)
```

## 2. Endpoints disponibles (déjà implémentés en Go)

| Domaine | Routes (`/api/v1/app`) | Handlers |
| --- | --- | --- |
| Catégories véhicules | `GET/POST /vehicle-categories`, `PATCH /vehicle-categories/{id}` | `ListVehicleCategories`, `CreateVehicleCategory`, `UpdateVehicleCategory` |
| Prestations | `GET/POST /services`, `PATCH /services/{id}` | `ListServices`, `CreateService`, `UpdateService` |
| Clients | `GET/POST /customers`, `PATCH /customers/{id}` | `ListCustomers`, `CreateCustomer`, `UpdateCustomer` |
| Véhicules | `GET/POST /vehicles`, `PATCH /vehicles/{id}` | `ListVehicles`, `CreateVehicle`, `UpdateVehicle` |
| Commandes | `GET/POST /wash-orders`, `PATCH /wash-orders/{id}` | `ListWashOrders`, `CreateWashOrder`, `UpdateWashOrder` |
| Ticket temps réel | `POST /orders`, `PATCH /orders/{id}/status` | `CreateOrder` (+ miroir `wash_orders`), `OrderStatus` |

Chaque route vérifie l'identité JWT, le `tenantId` (et `stationId` pour les commandes), et respecte l'isolation RLS via `set_config('app.tenant_id'/'app.station_id')`.

## 3. Client API TypeScript (`src/lib/api.ts`)

Les fonctions existent déjà et sont alignées sur ces endpoints :
`listVehicleCategories`, `createVehicleCategory`, `updateVehicleCategory`, `listServices`, `createService`, `updateService`, `listCustomers`, `createCustomer`, `updateCustomer`, `listVehicles`, `createVehicle`, `updateVehicle`, `listWashOrders`, `createWashOrder`, `updateWashOrder`, `createOrder`, `updateOrderStatus`.

Types alignés : `BusinessVehicleCategory`, `Service`, `Customer`, `Vehicle`, `WashOrder` (`src/types/erp.ts`).

## 4. Écrans & reliement

| Écran | État avant | État après reliement |
| --- | --- | --- |
| `ClientsTariffsView` (onglet Clients) | Lisait uniquement la fidélité agrégée (`workspace.customers`) en lecture | Ajout d'un **Répertoire clients CRM** chargé depuis `GET /customers` (recherche nom/téléphone), liste **Véhicules** depuis `GET /vehicles` (client relié, catégorie), formulaire de création client (`POST /customers`) — gated par `allowLoyaltyCRM` |
| `SettingsView` (Paramètres) | Onglet « Tarifs & Commissions » seulement (grille service_packages) | Nouvel onglet **« Catalogue métier »** : catégories de véhicules (`GET/POST/PATCH /vehicle-categories`) et prestations avec prix par catégorie (`GET/POST/PATCH /services`) — réservé OWNER (`catalog.manage` côté RBAC) |
| `BaysQueueView` / workflows ticket | Créaient `wash_tickets` (le backend crée le miroir `wash_orders`) | Inchangé côté appelant : `createOrder` reste la voie temps réel, le backend garantit la présence de l'enregistrement canonique `wash_orders` |

## 5. Règles non négociables respectées

- FCFA en entiers stricts partout (validation `price_fcfa >= 0`, plafond uint32 côté Go).
- Grand livre immuable intouché : les écritures caisse continuent de référencer les tickets, jamais les commandes.
- Idempotence conservée sur `POST /orders` (clé `Idempotency-Key`) ; `POST /wash-orders` est réservé aux corrections administratives hors flux caisse.
- Mutation en ligne uniquement (`requireOnline: true`) pour toutes les créations CRM.
