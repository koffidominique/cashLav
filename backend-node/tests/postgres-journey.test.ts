import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { Database } from '../src/config/database.js';
import { CashService } from '../src/modules/cash/cash-service.js';
import { authHeaders, makeConfig, makeResolver, stubNeonAuthClient, stubTokenVerifier } from './cash-integration-helpers.js';
import { localTestUrl, ticketFixture } from './postgres-test-helpers.js';

describe.skipIf(process.env.RUN_POSTGRES_CONCURRENCY !== '1')('parcours complet sur PostgreSQL réseau', () => {
  let pool: pg.Pool, db: Database;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: localTestUrl(), max: 10, statement_timeout: 15000 });
    db = drizzle(pool) as unknown as Database;
    await db.execute(sql`UPDATE subscription_plans SET updated_at = NOW(),
      entitlements = '{"maxStations":1,"maxUsers":5,"allowCrossStationAnalytics":false,"allowInventoryModule":true,"allowLoyaltyCRM":true,"allowCompensatingRefunds":false}'::jsonb
      WHERE code = 'STARTER'`);
  });
  afterAll(async () => { await pool?.end(); });

  it('enchaîne options, fidélité/CRM, transitions SMS, encaissement et annulation', async () => {
    const f = await ticketFixture(db, 80), washer = randomUUID(), optionId = randomUUID();
    await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washer}, ${f.tenant}, ${f.station}, 'Washer')`);
    await db.execute(sql`INSERT INTO sms_gateway_configs (tenant_id, enabled) VALUES (${f.tenant}, true)`);
    await db.execute(sql`INSERT INTO services (id, tenant_id, station_id, name, price_fcfa) VALUES (${optionId}, ${f.tenant}, ${f.station}, 'Cire métallique', 500)`);
    await db.execute(sql`INSERT INTO customers_loyalty (tenant_id, license_plate, client_name, wash_count, total_spent_fcfa)
      VALUES (${f.tenant}, 'LO-YAL-99', 'Fidèle', 9, 45000)`);
    await db.execute(sql`UPDATE tenants SET slug = ${f.tenant}, owner_email = 'owner@example.test' WHERE id = ${f.tenant}`);
    await db.execute(sql`UPDATE stations SET code = ${f.station}, commune = 'Abidjan' WHERE id = ${f.station}`);
    await db.execute(sql`INSERT INTO subscriptions (tenant_id, plan_code, status, current_period_start, current_period_end)
      VALUES (${f.tenant}, 'STARTER', 'ACTIVE', NOW(), NOW() + interval '30 days')`);

    const permissions = ['tickets.create', 'tickets.update', 'tickets.view', 'customers.view', 'settings.sms', 'workspace.view'];
    const app = await buildApp({ config: makeConfig(localTestUrl()), database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier, memberships: makeResolver(f.tenant, [f.station], permissions),
      neonAuthClient: stubNeonAuthClient, ticketsWritesEnabled: true, logger: false });
    try {
      const headers = authHeaders(f.tenant, f.station, randomUUID());
      const payload = { licensePlate: 'LO-YAL-99', vehicleModel: 'RAV4', category: 'BERLINE', clientName: 'Fidèle',
        clientPhone: '+2250700000007', packageId: f.pkg, extraOptionIds: [optionId], bayId: f.bayA, washerId: washer };
      const create = await app.inject({ method: 'POST', url: '/api/v1/app/orders', headers, payload });
      expect(create.statusCode, create.body).toBe(201);
      const ticketId = create.json().ticketId as string;
      const created = create.json().workspace.tickets.find((t: { id: string }) => t.id === ticketId);
      expect(created).toMatchObject({ basePriceFCFA: 5000, optionsPriceFCFA: 500, discountFCFA: 5000,
        totalFCFA: 500, isLoyaltyFree: true, extraOptions: ['Cire métallique'] });

      const transition = (status: string) => app.inject({ method: 'PATCH', url: `/api/v1/app/orders/${ticketId}/status`,
        headers: authHeaders(f.tenant, f.station), payload: { status } });
      const finish = await transition('FINITION');
      expect(finish.statusCode, finish.body).toBe(200);
      expect(finish.json().smsLog).toMatchObject({ triggerType: 'AUTO_VEHICLE_READY', status: 'DELIVERED' });
      const ready = await transition('PRET_A_ENCAISSER');
      expect(ready.statusCode, ready.body).toBe(200);
      expect(ready.json().smsLog ?? null).toBeNull();
      const afterReady = await db.execute(sql`SELECT b.status AS bay, b.current_ticket_id, w.status AS washer,
        (SELECT count(*)::int FROM sms_message_logs WHERE ticket_id = ${ticketId}) AS sms_count
        FROM wash_bays b, washers w WHERE b.id = ${f.bayA} AND w.id = ${washer}`);
      expect(afterReady.rows[0]).toMatchObject({ bay: 'LIBRE', current_ticket_id: null, washer: 'DISPONIBLE', sms_count: 1 });

      const cash = new CashService(db);
      await cash.open({ tenantId: f.tenant, stationId: f.station, openingFloatFCFA: 1000, operatorName: 'test', idempotencyKey: randomUUID() });
      const payment = await cash.payment({ tenantId: f.tenant, stationId: f.station, ticketId, cashReceivedFCFA: 1000, operatorName: 'test', idempotencyKey: randomUUID() });
      expect(payment.ok).toBe(true);
      const crm = await db.execute(sql`SELECT wash_count, total_spent_fcfa FROM customers_loyalty
        WHERE tenant_id = ${f.tenant} AND license_plate = 'LO-YAL-99'`);
      expect(crm.rows[0]).toMatchObject({ wash_count: 10, total_spent_fcfa: 45500 });
      const paidState = await db.execute(sql`SELECT status FROM wash_tickets WHERE id = ${ticketId}`);
      expect(paidState.rows[0]?.status).toBe('PAYE_ESPECES');

      // Nouveau client : la fiche CRM est créée à la commande, l’annulation reste possible.
      const second = await app.inject({ method: 'POST', url: '/api/v1/app/orders',
        headers: authHeaders(f.tenant, f.station, randomUUID()),
        payload: { licensePlate: 'NEW-001', vehicleModel: 'Corolla', category: 'BERLINE', clientName: 'Nouveau',
          clientPhone: '+2250500000001', packageId: f.pkg, extraOptionIds: [] } });
      expect(second.statusCode, second.body).toBe(201);
      const secondId = second.json().ticketId as string;
      const newCustomer = await db.execute(sql`SELECT wash_count FROM customers_loyalty
        WHERE tenant_id = ${f.tenant} AND license_plate = 'NEW-001'`);
      expect(newCustomer.rows[0]?.wash_count).toBe(0);
      const cancel = await app.inject({ method: 'PATCH', url: `/api/v1/app/orders/${secondId}/status`,
        headers: authHeaders(f.tenant, f.station), payload: { status: 'ANNULE', cancelReason: 'Test parcours' } });
      expect(cancel.statusCode, cancel.body).toBe(200);
      const cancelled = await db.execute(sql`SELECT status, cancel_reason FROM wash_tickets WHERE id = ${secondId}`);
      expect(cancelled.rows[0]).toMatchObject({ status: 'ANNULE', cancel_reason: 'Test parcours' });

      // Passerelle SMS : configuration persistante et envoi manuel simulé.
      const config = await app.inject({ method: 'PUT', url: '/api/v1/app/sms/config',
        headers: authHeaders(f.tenant, f.station), payload: { enabled: false, provider: 'MTN_CI_SMS', senderId: 'LAVAGECI',
          templateText: 'Bonjour {client}, ticket {ticket} prêt.', costPerSmsFCFA: 30, simulateFailureRatePercent: 0 } });
      expect(config.statusCode, config.body).toBe(200);
      expect(config.json().workspace.smsConfig).toMatchObject({ enabled: false, provider: 'MTN_CI_SMS', senderId: 'LAVAGECI' });
      const invalidConfig = await app.inject({ method: 'PUT', url: '/api/v1/app/sms/config',
        headers: authHeaders(f.tenant, f.station), payload: { provider: 'FAKE' } });
      expect(invalidConfig.statusCode).toBe(400);
      const manual = await app.inject({ method: 'POST', url: '/api/v1/app/sms/send',
        headers: authHeaders(f.tenant, f.station), payload: { ticketId, triggerType: 'MANUAL_RESEND' } });
      expect(manual.statusCode, manual.body).toBe(200);
      expect(manual.json().smsLog).toMatchObject({ triggerType: 'MANUAL_RESEND', recipientPhone: '+2250700000007' });
      const test = await app.inject({ method: 'POST', url: '/api/v1/app/sms/send',
        headers: authHeaders(f.tenant, f.station), payload: { recipientPhone: '+2250511112222', customMessage: 'Test', triggerType: 'GATEWAY_TEST' } });
      expect(test.statusCode, test.body).toBe(200);
      const noRecipient = await app.inject({ method: 'POST', url: '/api/v1/app/sms/send',
        headers: authHeaders(f.tenant, f.station), payload: {} });
      expect(noRecipient.statusCode).toBe(400);
      expect(noRecipient.json().code).toBe('RECIPIENT_REQUIRED');
    } finally { await app.close(); }
  });
});
