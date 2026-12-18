import { sql } from 'drizzle-orm';
import type { Database } from '../../config/database.js';
import * as m from './workspace-mappers.js';

export class WorkspaceConfigurationError extends Error {}
export class WorkspaceScopeError extends Error {}

/** Legacy 001 + 003..007. Fail closed if the historical data has not been reconciled. */
export class WorkspaceService {
  constructor(private readonly db: Database) {}
  async getWorkspace(tenantId: string, stationId: string, allowedStations: readonly string[], permissions: readonly string[]) {
    if (!allowedStations.includes(stationId)) throw new WorkspaceScopeError('Station non autorisée');
    const can = (permission: string) => permissions.includes(permission);
    const empty = { rows: [] as Record<string, unknown>[] };
    return this.db.transaction(async tx => {
      await tx.execute(sql`SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY`);
      const [tenantResult, stationsResult, planResult, subscriptionResult, smsResult, hiddenStationsResult] = await Promise.all([
        tx.execute(sql`SELECT * FROM tenants WHERE id = ${tenantId}`),
        tx.execute(sql`SELECT * FROM stations WHERE tenant_id = ${tenantId} AND id IN (${sql.join(allowedStations.map(id => sql`${id}`), sql`, `)}) ORDER BY name, id`),
        tx.execute(sql`SELECT p.* FROM subscription_plans p JOIN tenants t ON t.plan_code = p.code WHERE t.id = ${tenantId}`),
        tx.execute(sql`SELECT * FROM subscriptions WHERE tenant_id = ${tenantId} ORDER BY current_period_end DESC LIMIT 1`),
        can('settings.sms') ? tx.execute(sql`SELECT * FROM sms_gateway_configs WHERE tenant_id = ${tenantId}`) : Promise.resolve(empty),
        tx.execute(sql`SELECT EXISTS(SELECT 1 FROM stations WHERE tenant_id = ${tenantId} AND id NOT IN (${sql.join(allowedStations.map(id => sql`${id}`), sql`, `)})) AS hidden`),
      ]);
      const tenant = tenantResult.rows[0]; const plan = planResult.rows[0];
      const subscription = subscriptionResult.rows[0]; const sms = smsResult.rows[0];
      const stations = stationsResult.rows;
      if (!stations.some(r => r.id === stationId && r.is_active === true)) {
        throw new WorkspaceScopeError('Le workspace contient des données communes à toutes les stations du tenant');
      }
      const has = {
        tickets: can('tickets.view'), catalog: can('services.view'), washers: can('washers.view'),
        cash: can('cash.view'), inventory: can('inventory.view'), planning: can('planning.view'),
        sms: can('settings.sms'), customers: can('customers.view') && hiddenStationsResult.rows[0]?.hidden === false,
      };
      const redacted = Object.entries(has).filter(([, allowed]) => !allowed).map(([domain]) => domain);
      const entitlements = plan?.entitlements as Record<string, unknown> | undefined;
      const flags = ['allowCrossStationAnalytics', 'allowInventoryModule', 'allowLoyaltyCRM', 'allowCompensatingRefunds'];
      if (!tenant?.slug || !tenant.owner_email || !subscription?.current_period_end || subscription.plan_code !== tenant.plan_code || !plan?.updated_at || (has.sms && !sms) ||
        !entitlements || typeof entitlements.maxStations !== 'number' || typeof entitlements.maxUsers !== 'number' ||
        flags.some(key => typeof entitlements[key] !== 'boolean') || stations.some(r => !r.code || !r.commune)) {
        throw new WorkspaceConfigurationError('Métadonnées workspace incomplètes');
      }
      const [bays, packages, options, washers, tickets, sessions, ledger, inventory, customers, logs, shifts, leaves] = await Promise.all([
        has.tickets ? tx.execute(sql`SELECT * FROM wash_bays WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY name, id`) : Promise.resolve(empty),
        has.catalog ? tx.execute(sql`SELECT * FROM service_packages WHERE tenant_id = ${tenantId} ORDER BY name, id`) : Promise.resolve(empty),
        has.catalog ? tx.execute(sql`SELECT * FROM services WHERE tenant_id = ${tenantId} AND station_id = ${stationId} AND is_active ORDER BY name, id`) : Promise.resolve(empty),
        has.washers ? tx.execute(sql`SELECT * FROM washers WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY full_name, id`) : Promise.resolve(empty),
        has.tickets ? tx.execute(sql`SELECT * FROM wash_tickets WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY created_at DESC, id`) : Promise.resolve(empty),
        has.cash ? tx.execute(sql`SELECT * FROM cash_sessions WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY opened_at DESC, id`) : Promise.resolve(empty),
        has.cash ? tx.execute(sql`SELECT * FROM cash_ledger_entries WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY created_at DESC, id`) : Promise.resolve(empty),
        has.inventory ? tx.execute(sql`SELECT * FROM inventory_items WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY name, id`) : Promise.resolve(empty),
        has.customers ? tx.execute(sql`SELECT * FROM customers_loyalty WHERE tenant_id = ${tenantId} ORDER BY license_plate`) : Promise.resolve(empty),
        has.sms ? tx.execute(sql`SELECT * FROM sms_message_logs WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY created_at DESC, id`) : Promise.resolve(empty),
        has.planning ? tx.execute(sql`SELECT * FROM shifts WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY shift_date, id`) : Promise.resolve(empty),
        has.planning ? tx.execute(sql`SELECT * FROM leaves WHERE tenant_id = ${tenantId} AND station_id = ${stationId} ORDER BY start_date, id`) : Promise.resolve(empty),
      ]);
      if (inventory.rows.some(r => !r.sku) || shifts.rows.some(r => !r.washer_id || !r.start_time || !r.end_time || !r.updated_by || !r.updated_at) ||
          leaves.rows.some(r => !r.washer_id || !r.leave_type)) throw new WorkspaceConfigurationError('Données métier workspace incomplètes');
      return {
        access: { version: 1, redacted, stationsComplete: hiddenStationsResult.rows[0]?.hidden === false },
        tenant: { id: String(tenant.id), name: String(tenant.name), slug: String(tenant.slug), planCode: String(tenant.plan_code),
          status: String(tenant.status), ownerEmail: String(tenant.owner_email),
          subscriptionEndsAt: new Date(subscription.current_period_end as string).toISOString(), createdAt: new Date(tenant.created_at as string).toISOString(),
          ...(tenant.app_name ? { appName: String(tenant.app_name) } : {}), ...(tenant.app_logo ? { appLogo: String(tenant.app_logo) } : {}) },
        plan: { code: String(plan.code), name: String(plan.name), description: String(plan.description ?? ''),
          monthlyPriceFCFA: Number(plan.price_fcfa), entitlements, updatedAt: new Date(plan.updated_at as string).toISOString() },
        stations: stations.map(m.station), activeStationId: stationId, bays: bays.rows.map(m.bay),
        packages: packages.rows.map(m.servicePackage), options: options.rows.map(r => ({ id: String(r.id), name: String(r.name), priceFCFA: Number(r.price_fcfa) })),
        washers: washers.rows.map(m.washer), tickets: tickets.rows.map(m.ticket), cashSessions: sessions.rows.map(m.mapCashSessionRow),
        cashLedger: ledger.rows.map(m.mapLedgerRow), inventory: inventory.rows.map(m.inventory), customers: customers.rows.map(m.customer),
        smsConfig: sms ? m.smsConfig(sms) : null, smsLogs: logs.rows.map(m.smsLog), weeklyShifts: shifts.rows.map(m.shift), leaveRequests: leaves.rows.map(m.leave),
      };
    });
  }
}
