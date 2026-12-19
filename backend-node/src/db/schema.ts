import {
  pgTable,
  index,
  text,
  integer,
  boolean,
  timestamp,
  jsonb,
  uuid,
  numeric,
} from 'drizzle-orm/pg-core';

export const tenants = pgTable('tenants', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  status: text('status').notNull().default('active'),
  planCode: text('plan_code').notNull().default('standard'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const stations = pgTable('stations', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  address: text('address'),
  phone: text('phone'),
  settings: jsonb('settings'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const washBays = pgTable('wash_bays', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationId: uuid('station_id').references(() => stations.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  bayType: text('bay_type').notNull(),
  status: text('status').notNull().default('available'),
  lastCleaningAt: timestamp('last_cleaning_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const washers = pgTable('washers', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationId: uuid('station_id').references(() => stations.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  role: text('role').notNull().default('cashier'),
  isActive: boolean('is_active').notNull().default(true),
  pinHash: text('pin_hash'),
  hourlyRate: numeric('hourly_rate', { precision: 10, scale: 2 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const members = pgTable('members', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationIds: uuid('station_ids').array().notNull().default([]),
  userId: text('user_id').notNull(),
  role: text('role').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  permissions: text('permissions').array().notNull().default([]),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const cashSessions = pgTable('cash_sessions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationId: uuid('station_id').references(() => stations.id, { onDelete: 'cascade' }).notNull(),
  washerId: uuid('washer_id').references(() => washers.id),
  openedAt: timestamp('opened_at').notNull().defaultNow(),
  closedAt: timestamp('closed_at'),
  initialAmount: numeric('initial_amount', { precision: 10, scale: 2 }).notNull().default('0'),
  finalAmount: numeric('final_amount', { precision: 10, scale: 2 }),
  status: text('status').notNull().default('open'),
  notes: text('notes'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const cashExpenses = pgTable('cash_expenses', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationId: uuid('station_id').references(() => stations.id, { onDelete: 'cascade' }).notNull(),
  cashSessionId: uuid('cash_session_id').references(() => cashSessions.id),
  amount: numeric('amount', { precision: 10, scale: 2 }).notNull(),
  description: text('description').notNull(),
  category: text('category').notNull(),
  createdBy: uuid('created_by').references(() => washers.id),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const inventoryItems = pgTable('inventory_items', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationId: uuid('station_id').references(() => stations.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  sku: text('sku'),
  category: text('category').notNull(),
  quantity: numeric('quantity', { precision: 10, scale: 2 }).notNull().default('0'),
  unit: text('unit').notNull(),
  minThreshold: numeric('min_threshold', { precision: 10, scale: 2 }).default('0'),
  unitPrice: numeric('unit_price', { precision: 10, scale: 2 }),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const vehicleCategories = pgTable('vehicle_categories', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  description: text('description'),
  priceMultiplier: numeric('price_multiplier', { precision: 5, scale: 2 }).notNull().default('1'),
  sortOrder: integer('sort_order').notNull().default(0),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const services = pgTable('services', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  description: text('description'),
  basePrice: numeric('base_price', { precision: 10, scale: 2 }).notNull(),
  durationMinutes: integer('duration_minutes'),
  category: text('category'),
  isActive: boolean('is_active').notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const customersLoyalty = pgTable('customers_loyalty', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  phone: text('phone').notNull(),
  name: text('name'),
  email: text('email'),
  loyaltyPoints: integer('loyalty_points').notNull().default(0),
  totalVisits: integer('total_visits').notNull().default(0),
  lastVisitAt: timestamp('last_visit_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const washTickets = pgTable('wash_tickets', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationId: uuid('station_id').references(() => stations.id, { onDelete: 'cascade' }).notNull(),
  bayId: uuid('bay_id').references(() => washBays.id),
  washerId: uuid('washer_id').references(() => washers.id),
  customerId: uuid('customer_id').references(() => customersLoyalty.id),
  vehicleCategoryId: uuid('vehicle_category_id').references(() => vehicleCategories.id),
  serviceIds: uuid('service_ids').array(),
  licensePlate: text('license_plate'),
  vehicleModel: text('vehicle_model'),
  status: text('status').notNull().default('pending'),
  totalAmount: numeric('total_amount', { precision: 10, scale: 2 }).notNull(),
  paidAmount: numeric('paid_amount', { precision: 10, scale: 2 }).default('0'),
  paymentMethod: text('payment_method'),
  startedAt: timestamp('started_at'),
  completedAt: timestamp('completed_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const shifts = pgTable('shifts', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationId: uuid('station_id').references(() => stations.id, { onDelete: 'cascade' }).notNull(),
  washerId: uuid('washer_id').references(() => washers.id),
  date: timestamp('date').notNull(),
  startTime: text('start_time').notNull(),
  endTime: text('end_time').notNull(),
  status: text('status').notNull().default('scheduled'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const leaves = pgTable('leaves', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  stationId: uuid('station_id').references(() => stations.id, { onDelete: 'cascade' }).notNull(),
  washerId: uuid('washer_id').references(() => washers.id),
  startDate: timestamp('start_date').notNull(),
  endDate: timestamp('end_date').notNull(),
  type: text('type').notNull(),
  status: text('status').notNull().default('pending'),
  reason: text('reason'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const subscriptionPlans = pgTable('subscription_plans', {
  id: uuid('id').primaryKey().defaultRandom(),
  name: text('name').notNull(),
  code: text('code').notNull().unique(),
  price: numeric('price', { precision: 10, scale: 2 }).notNull(),
  interval: text('interval').notNull(),
  features: jsonb('features'),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const subscriptions = pgTable('subscriptions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  planId: uuid('plan_id').references(() => subscriptionPlans.id),
  status: text('status').notNull().default('active'),
  startedAt: timestamp('started_at').notNull().defaultNow(),
  nextBillingAt: timestamp('next_billing_at'),
  canceledAt: timestamp('canceled_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const supportTickets = pgTable('support_tickets', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }),
  stationId: uuid('station_id').references(() => stations.id),
  subject: text('subject').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull().default('open'),
  priority: text('priority').notNull().default('normal'),
  createdBy: text('created_by'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const supportTicketMessages = pgTable('support_ticket_messages', {
  id: uuid('id').primaryKey().defaultRandom(),
  ticketId: uuid('ticket_id').references(() => supportTickets.id, { onDelete: 'cascade' }).notNull(),
  sender: text('sender').notNull(),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const smsGatewayConfigs = pgTable('sms_gateway_configs', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  provider: text('provider').notNull(),
  credentials: jsonb('credentials').notNull(),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const smsMessageLogs = pgTable('sms_message_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id),
  toPhone: text('to_phone').notNull(),
  message: text('message').notNull(),
  status: text('status').notNull(),
  provider: text('provider').notNull(),
  errorMessage: text('error_message'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const analyticsEvents = pgTable('analytics_events', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id),
  stationId: uuid('station_id').references(() => stations.id),
  eventType: text('event_type').notNull(),
  eventData: jsonb('event_data'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const idempotencyKeys = pgTable('idempotency_keys', {
  id: uuid('id').primaryKey().defaultRandom(),
  key: text('key').notNull().unique(),
  tenantId: uuid('tenant_id').references(() => tenants.id),
  requestHash: text('request_hash').notNull(),
  responseData: jsonb('response_data'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  expiresAt: timestamp('expires_at').notNull(),
});

export const tenantTicketCounters = pgTable('tenant_ticket_counters', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  year: integer('year').notNull(),
  counter: integer('counter').notNull().default(0),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
});

export const servicePackages = pgTable('service_packages', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  name: text('name').notNull(),
  description: text('description'),
  serviceIds: uuid('service_ids').array().notNull(),
  discountPercentage: numeric('discount_percentage', { precision: 5, scale: 2 }),
  isActive: boolean('is_active').notNull().default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const subscriptionRequests = pgTable('subscription_requests', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  planCode: text('plan_code').notNull(),
  status: text('status').notNull().default('pending'),
  paymentData: jsonb('payment_data'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const auditLogs = pgTable('audit_logs', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id),
  stationId: uuid('station_id').references(() => stations.id),
  actorUserId: text('actor_user_id'),
  actorRole: text('actor_role'),
  action: text('action').notNull(),
  resourceType: text('resource_type').notNull(),
  resourceId: uuid('resource_id'),
  oldValues: jsonb('old_values'),
  newValues: jsonb('new_values'),
  requestId: text('request_id'),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
});

export const planOverrides = pgTable('plan_overrides', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  overrideData: jsonb('override_data').notNull(),
  expiresAt: timestamp('expires_at'),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  tenantIdx: index('plan_overrides_tenant_idx').on(table.tenantId),
  expiresIdx: index('plan_overrides_expires_idx').on(table.expiresAt),
}));

export const planVersions = pgTable('plan_versions', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  planCode: text('plan_code').notNull(),
  entitlements: jsonb('entitlements').notNull(),
  changedAt: timestamp('changed_at').notNull().defaultNow(),
  changedBy: text('changed_by'),
  reason: text('reason'),
}, (table) => ({
  tenantIdx: index('plan_versions_tenant_idx').on(table.tenantId),
}));

export const upgradeRules = pgTable('upgrade_rules', {
  id: uuid('id').primaryKey().defaultRandom(),
  tenantId: uuid('tenant_id').references(() => tenants.id, { onDelete: 'cascade' }).notNull(),
  minMonthsActive: integer('min_months_active').default(0),
  minCashSessions: integer('min_cash_sessions').default(0),
  noUnpaidExpenses: boolean('no_unpaid_expenses').default(false),
  allowedTargetPlans: text('allowed_target_plans').notNull().default('[]'),
  active: boolean('active').default(true),
  createdAt: timestamp('created_at').notNull().defaultNow(),
  updatedAt: timestamp('updated_at').notNull().defaultNow(),
}, (table) => ({
  tenantIdx: index('upgrade_rules_tenant_idx').on(table.tenantId),
}));
