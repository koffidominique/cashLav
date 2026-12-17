# Inventaire initial PostgreSQL

Source : `migrations/001_init_schema.sql` (initialisation historique, non preuve de l'état réel du projet Neon). 23 déclarations `CREATE TABLE IF NOT EXISTS` identifiées. Aucun accès distant, inventaire de volume, vérification de migration appliquée ou sauvegarde n'a été effectué.

| Table | Domaine / liens principaux (à confirmer sur SQL complet et base) |
|---|---|
| `tenants` | Racine tenant, statut/plan |
| `stations` | Tenant |
| `wash_bays` | Tenant/station, ticket courant |
| `washers` | Tenant/station, commissions/avances |
| `service_packages` | Catalogue forfaits et tarifs JSONB |
| `vehicle_categories` | Référentiel |
| `services` | Tenant/station |
| `wash_tickets` | Tenant/station, forfait/baie/laveur, montants et statuts |
| `cash_sessions` | Tenant/station, ouverture/clôture et totaux |
| `cash_expenses` | Tenant/station/session |
| `inventory_items` | Tenant/station, quantité et seuil |
| `customers_loyalty` | Tenant + plaque (clé composite) |
| `sms_gateway_configs` | Tenant |
| `sms_message_logs` | Tenant/station/ticket |
| `members` | Tenant/station, email et rôle; unique tenant/email |
| `shifts` | Tenant/station/laveur |
| `leaves` | Tenant/station/laveur |
| `analytics_events` | Événements analytiques (colonnes à détailler) |
| `subscription_plans` | Plans |
| `subscriptions` | Abonnements (colonnes/liaisons à détailler) |
| `subscription_requests` | Demandes d'abonnement |
| `support_tickets` | Support |
| `support_ticket_messages` | Messages de support |

## Limites et points à valider

- L'audit initial visible confirme UUID/`uuid-ossp` pour plusieurs tables, montants `*_fcfa` en entiers, timestamps, JSONB pour options/prix, cascades de suppression tenant et références vers stations/services/tickets.
- Les scripts Go et le code handler référencent possiblement des tables additionnelles ou ajoutées par migrations distinctes (notamment ledger, idempotence, RBAC, CRM). La liste de ce seul SQL ne suffit pas à conclure au schéma complet : inventorier tous les SQL/DDL et comparer à un dump de préproduction.
- Contrôler pour chaque table : colonnes/type/nullabilité/default, PK/FK, index/unique/check, cascade, RLS/policies, triggers, séquences, extension, références croisées tenant+station, données historiques et code consommateur. Ce travail live est conditionné à un accès sécurisé, non fourni ici.
- Des tables `cash_ledger_entries`, `idempotency_records`, `erp_memberships`, `tenant_members`, `station_memberships`, `roles`, `role_permissions`, `permissions`, `user_permission_overrides`, `permission_audit_logs`, `users` et `user_profiles` sont référencées par les handlers Go mais n'apparaissent pas dans les déclarations `CREATE TABLE` de la migration initiale présentée. Il faut retrouver leur migration/DDL et comparer à la base cible avant tout port. Le repository d'auth Node actuel les consulte en lecture seulement et échoue fermé si elles manquent.
- La commande présente dans des scripts Go doit être revue sans afficher ni recopier de secret. Tout secret historique détecté est à traiter comme compromis; rotation explicite/coordonnée, sans toucher à la base de production dans cet audit.

## Index, RLS et idempotence — observations statiques de `001_init_schema.sql`

Les index explicites de ce fichier sont : `idx_wash_tickets_tenant_station(tenant_id,station_id)`, `idx_wash_tickets_status(status)`, `idx_wash_tickets_created(created_at DESC)`, `idx_sms_logs_tenant_station(tenant_id,station_id)`, `idx_sms_logs_created(created_at DESC)`, `idx_cash_sessions_tenant_station(tenant_id,station_id)`, `idx_cash_sessions_status(status)`, `idx_analytics_events_tenant_station(tenant_id,station_id)`, `idx_analytics_events_created(created_at DESC)`, `idx_members_tenant(tenant_id)`, `idx_washers_tenant_station(tenant_id,station_id)`, `idx_stations_tenant(tenant_id)`, `idx_wash_bays_tenant_station(tenant_id,station_id)`, `idx_inventory_tenant_station(tenant_id,station_id)`. Ces `CREATE INDEX` ne comportent pas `IF NOT EXISTS`, donc le fichier n'est pas entièrement rejouable tel quel.

Le SQL active RLS sur 18 tables et définit des fonctions `auth.tenant_id()` / `auth.station_id()`, mais aucune instruction `CREATE POLICY` ni `CREATE SCHEMA auth` n'a été trouvée dans ce fichier. Il faut retrouver d'autres scripts d'initialisation et vérifier la base effective avant de conclure sur le cloisonnement. L'absence de `CREATE POLICY` ici est un risque majeur si aucune politique n'est créée ailleurs.

La migration initiale ne déclare pas de contrainte unique sur ticket number ni idempotency key, ni table de ledger visible; ces structures sont référencées par Go et à retrouver ailleurs. Ne pas générer un Drizzle baseline directement depuis ce fichier incomplet.

## Préservation

Aucune migration exécutée. Toute évolution doit être additive, versionnée, transactionnelle lorsque possible, vérifiée contre un dump restauré et accompagnée de checks de comptage/référentialité avant/après. Aucune suppression ou réinitialisation autorisée par ce document.

## Détail des colonnes tel que défini dans `001_init_schema.sql`

Notation : `!` = NOT NULL, `PK` = clé primaire inline, `FK` = référence. Les valeurs DEFAULT sont volontairement omises ici; se référer au SQL source pour les expressions exactes. Ce détail ne prouve pas le schéma déployé.


### `tenants`

`id` `UUID` (PK), `name` `VARCHAR(255)` (NOT NULL), `status` `VARCHAR(50)` (NOT NULL), `plan_code` `VARCHAR(50)`, `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `stations`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `name` `VARCHAR(255)` (NOT NULL), `address` `TEXT`, `phone` `VARCHAR(50)`, `is_active` `BOOLEAN` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `wash_bays`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `name` `VARCHAR(100)` (NOT NULL), `bay_type` `VARCHAR(50)` (NOT NULL), `status` `VARCHAR(50)` (NOT NULL), `current_ticket_id` `UUID`, `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `washers`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `full_name` `VARCHAR(255)` (NOT NULL), `phone` `VARCHAR(50)`, `specialty` `VARCHAR(100)`, `status` `VARCHAR(50)` (NOT NULL), `daily_advances_fcfa` `INTEGER`, `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `service_packages`

`id` `VARCHAR(100)` (PK), `name` `VARCHAR(255)` (NOT NULL), `description` `TEXT`, `duration_minutes` `INTEGER` (NOT NULL), `commission_rate` `NUMERIC(5,2)` (NOT NULL), `prices_fcfa` `JSONB` (NOT NULL), `shampoo_ml` `INTEGER`, `wax_ml` `INTEGER`, `rim_cleaner_ml` `INTEGER`, `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `vehicle_categories`

`id` `VARCHAR(50)` (PK), `name` `VARCHAR(100)` (NOT NULL), `description` `TEXT`, `sort_order` `INTEGER`, `created_at` `TIMESTAMPTZ` (NOT NULL).


### `services`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `name` `VARCHAR(255)` (NOT NULL), `description` `TEXT`, `price_fcfa` `INTEGER` (NOT NULL), `duration_minutes` `INTEGER`, `is_active` `BOOLEAN` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `wash_tickets`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `ticket_number` `VARCHAR(50)` (NOT NULL), `license_plate` `VARCHAR(50)`, `vehicle_model` `VARCHAR(255)`, `category` `VARCHAR(50)` (NOT NULL), `client_name` `VARCHAR(255)`, `client_phone` `VARCHAR(50)`, `package_id` `VARCHAR(100)` (FK service_packages.id), `package_name` `VARCHAR(255)`, `extra_options` `JSONB`, `bay_id` `UUID` (FK wash_bays.id), `washer_id` `UUID` (FK washers.id), `status` `VARCHAR(50)` (NOT NULL), `base_price_fcfa` `INTEGER` (NOT NULL), `options_price_fcfa` `INTEGER` (NOT NULL), `discount_fcfa` `INTEGER` (NOT NULL), `total_fcfa` `INTEGER` (NOT NULL), `is_loyalty_free` `BOOLEAN` (NOT NULL), `cash_received_fcfa` `INTEGER`, `change_returned_fcfa` `INTEGER`, `washer_commission_fcfa` `INTEGER`, `created_at` `TIMESTAMPTZ` (NOT NULL), `started_at` `TIMESTAMPTZ`, `paid_at` `TIMESTAMPTZ`.


### `cash_sessions`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `opened_at` `TIMESTAMPTZ` (NOT NULL), `closed_at` `TIMESTAMPTZ`, `opening_float_fcfa` `INTEGER` (NOT NULL), `total_cash_in_fcfa` `INTEGER`, `total_cash_out_fcfa` `INTEGER`, `expected_cash_fcfa` `INTEGER`, `counted_cash_fcfa` `INTEGER`, `variance_fcfa` `INTEGER`, `status` `VARCHAR(50)` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL).


### `cash_expenses`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `session_id` `UUID` (NOT NULL, FK cash_sessions.id), `category` `VARCHAR(100)` (NOT NULL), `description` `TEXT`, `amount_fcfa` `INTEGER` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL).


### `inventory_items`

`id` `VARCHAR(100)` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `name` `VARCHAR(255)` (NOT NULL), `unit` `VARCHAR(50)` (NOT NULL), `quantity` `NUMERIC(10,2)` (NOT NULL), `min_threshold` `NUMERIC(10,2)` (NOT NULL), `unit_cost_fcfa` `INTEGER`, `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `customers_loyalty`

`tenant_id` `UUID` (NOT NULL, FK tenants.id), `license_plate` `VARCHAR(50)` (NOT NULL), `client_name` `VARCHAR(255)`, `client_phone` `VARCHAR(50)`, `vehicle_model` `VARCHAR(255)`, `category` `VARCHAR(50)`, `wash_count` `INTEGER` (NOT NULL), `total_spent_fcfa` `INTEGER` (NOT NULL), `last_visit_at` `TIMESTAMPTZ` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL). Contraintes: PRIMARY KEY (tenant_id, license_plate).


### `sms_gateway_configs`

`tenant_id` `UUID` (PK, FK tenants.id), `enabled` `BOOLEAN` (NOT NULL), `provider` `VARCHAR(100)` (NOT NULL), `sender_id` `VARCHAR(20)` (NOT NULL), `template_text` `TEXT` (NOT NULL), `cost_per_sms_fcfa` `INTEGER` (NOT NULL), `simulate_failure_rate_percent` `INTEGER`, `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `sms_message_logs`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `ticket_id` `UUID` (FK wash_tickets.id), `ticket_number` `VARCHAR(50)`, `license_plate` `VARCHAR(50)`, `client_name` `VARCHAR(255)`, `recipient_phone` `VARCHAR(50)` (NOT NULL), `carrier_label` `VARCHAR(100)`, `provider` `VARCHAR(100)`, `sender_id` `VARCHAR(20)`, `message_body` `TEXT`, `trigger_type` `VARCHAR(100)`, `status` `VARCHAR(50)` (NOT NULL), `gateway_message_id` `VARCHAR(255)`, `delivery_receipt_code` `VARCHAR(100)`, `latency_ms` `INTEGER`, `cost_fcfa` `INTEGER`, `error_reason` `TEXT`, `triggered_by` `VARCHAR(255)`, `created_at` `TIMESTAMPTZ` (NOT NULL).


### `members`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (FK stations.id), `email` `VARCHAR(255)` (NOT NULL), `full_name` `VARCHAR(255)`, `role` `VARCHAR(100)` (NOT NULL), `phone` `VARCHAR(50)`, `is_active` `BOOLEAN` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL). Contraintes: UNIQUE(tenant_id, email).


### `shifts`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `washer_id` `UUID` (FK washers.id), `shift_date` `DATE` (NOT NULL), `shift_type` `VARCHAR(50)` (NOT NULL), `status` `VARCHAR(50)` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL).


### `leaves`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `washer_id` `UUID` (FK washers.id), `start_date` `DATE` (NOT NULL), `end_date` `DATE` (NOT NULL), `reason` `TEXT`, `status` `VARCHAR(50)` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `analytics_events`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (NOT NULL, FK stations.id), `event_type` `VARCHAR(100)` (NOT NULL), `event_data` `JSONB`, `created_at` `TIMESTAMPTZ` (NOT NULL).


### `subscription_plans`

`code` `VARCHAR(50)` (PK), `name` `VARCHAR(255)` (NOT NULL), `description` `TEXT`, `price_fcfa` `INTEGER` (NOT NULL), `max_stations` `INTEGER`, `max_tickets_per_month` `INTEGER`, `features` `JSONB`, `is_active` `BOOLEAN` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL).


### `subscriptions`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `plan_code` `VARCHAR(50)` (FK subscription_plans.code), `status` `VARCHAR(50)` (NOT NULL), `current_period_start` `TIMESTAMPTZ` (NOT NULL), `current_period_end` `TIMESTAMPTZ` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `subscription_requests`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `request_type` `VARCHAR(50)` (NOT NULL), `requested_plan_code` `VARCHAR(50)`, `status` `VARCHAR(50)` (NOT NULL), `notes` `TEXT`, `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `support_tickets`

`id` `UUID` (PK), `tenant_id` `UUID` (NOT NULL, FK tenants.id), `station_id` `UUID` (FK stations.id), `subject` `VARCHAR(255)` (NOT NULL), `description` `TEXT` (NOT NULL), `status` `VARCHAR(50)` (NOT NULL), `priority` `VARCHAR(50)` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL), `updated_at` `TIMESTAMPTZ` (NOT NULL).


### `support_ticket_messages`

`id` `UUID` (PK), `ticket_id` `UUID` (NOT NULL, FK support_tickets.id), `sender_email` `VARCHAR(255)` (NOT NULL), `message` `TEXT` (NOT NULL), `is_internal` `BOOLEAN` (NOT NULL), `created_at` `TIMESTAMPTZ` (NOT NULL).
