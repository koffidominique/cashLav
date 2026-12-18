import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { drizzle } from 'drizzle-orm/node-postgres';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import type { Database } from '../src/config/database.js';
import { CashService } from '../src/modules/cash/cash-service.js';
import { TicketsService } from '../src/modules/tickets/tickets-service-tx.js';
import { authHeaders, makeConfig, makeResolver, stubNeonAuthClient, stubTokenVerifier } from './cash-integration-helpers.js';
import { localTestUrl, ticketFixture } from './postgres-test-helpers.js';

describe.skipIf(process.env.RUN_POSTGRES_CONCURRENCY !== '1')('tickets et baies sur PostgreSQL réseau', () => {
  let pool: pg.Pool, db: Database;
  beforeAll(async () => {
    pool = new pg.Pool({ connectionString: localTestUrl(), max: 10, statement_timeout: 15000 });
    db = drizzle(pool) as unknown as Database;
    await db.execute(sql`UPDATE subscription_plans SET updated_at = NOW(), entitlements = '{"maxStations":1,"maxUsers":5,"allowCrossStationAnalytics":false,"allowInventoryModule":false,"allowLoyaltyCRM":false,"allowCompensatingRefunds":false}'::jsonb WHERE code = 'STARTER'`);
  });
  afterAll(async () => { await pool?.end(); });

  it('affecte un laveur à la création, refuse le paiement prématuré puis libère la baie et le laveur', async () => {
    const f = await ticketFixture(db, 80), washer = randomUUID();
    await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washer}, ${f.tenant}, ${f.station}, 'Washer')`);
    await db.execute(sql`INSERT INTO sms_gateway_configs (tenant_id, enabled) VALUES (${f.tenant}, false)`);
    const app = await buildApp({ config: makeConfig(localTestUrl()), database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier, memberships: makeResolver(f.tenant, [f.station], ['tickets.create', 'tickets.update']),
      neonAuthClient: stubNeonAuthClient, ticketsWritesEnabled: true, logger: false });
    try {
      const headers = authHeaders(f.tenant, f.station, randomUUID());
      const payload = { licensePlate: 'AB-123', vehicleModel: 'Modèle', category: 'BERLINE', clientName: 'Client', clientPhone: '', packageId: f.pkg, extraOptionIds: [], bayId: f.bayA, washerId: washer };
      const create = () => app.inject({ method: 'POST', url: '/api/v1/app/orders', headers, payload });
      const [a, b] = await Promise.all([create(), create()]);
      expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
      const id = a.json().ticketId;
      expect(b.json().ticketId).toBe(id);
      const cash = new CashService(db);
      await cash.open({ tenantId: f.tenant, stationId: f.station, openingFloatFCFA: 1000, operatorName: 'test', idempotencyKey: randomUUID() });
      await expect(cash.payment({ tenantId: f.tenant, stationId: f.station, ticketId: id, cashReceivedFCFA: 5000, operatorName: 'test', idempotencyKey: randomUUID() })).rejects.toMatchObject({ code: 'TICKET_NOT_READY' });
      const transition = (status: string, h = headers) => app.inject({ method: 'PATCH', url: `/api/v1/app/orders/${id}/status`, headers: h, payload: { status } });
      expect((await transition('PAYE_ESPECES')).statusCode).toBe(400);
      expect((await transition('FINITION', authHeaders(f.tenant, randomUUID()))).statusCode).toBe(403);
      await db.execute(sql`UPDATE wash_tickets SET client_phone = '+2250700000001' WHERE id = ${id}`);
      await db.execute(sql`UPDATE sms_gateway_configs SET enabled = true WHERE tenant_id = ${f.tenant}`);
      const finish = await transition('FINITION');
      expect(finish.statusCode, finish.body).toBe(200);
      expect(finish.json().smsLog).toMatchObject({ triggerType: 'AUTO_VEHICLE_READY', status: 'DELIVERED', recipientPhone: '+2250700000001' });
      const [ready, replay] = await Promise.all([transition('PRET_A_ENCAISSER'), transition('PRET_A_ENCAISSER')]);
      expect([ready.statusCode, replay.statusCode]).toEqual([200, 200]);
      const autoLogs = await db.execute(sql`SELECT count(*)::int AS n FROM sms_message_logs
        WHERE ticket_id = ${id} AND trigger_type = 'AUTO_VEHICLE_READY'`);
      expect(autoLogs.rows[0]?.n).toBe(1);
      const state = await db.execute(sql`SELECT b.status AS bay, b.current_ticket_id, w.status AS washer, t.status AS ticket,
        (SELECT count(*)::int FROM inventory_consumptions WHERE ticket_id = t.id) AS consumptions
        FROM wash_tickets t JOIN wash_bays b ON b.id = t.bay_id JOIN washers w ON w.id = t.washer_id WHERE t.id = ${id}`);
      expect(state.rows[0]).toMatchObject({ bay: 'LIBRE', current_ticket_id: null, washer: 'DISPONIBLE', ticket: 'PRET_A_ENCAISSER', consumptions: 1 });
      const payment = await cash.payment({ tenantId: f.tenant, stationId: f.station, ticketId: id, cashReceivedFCFA: 5000, operatorName: 'test', idempotencyKey: randomUUID() });
      expect(payment.ok).toBe(true);
      expect((await transition('FINITION')).statusCode).toBe(409);
    } finally { await app.close(); }
  });

  it('annule un ticket, libère baie et laveur, refuse l’encaissement et protège un ticket payé', async () => {
    const f = await ticketFixture(db, 0), washer = randomUUID(), service = new TicketsService(db);
    await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washer}, ${f.tenant}, ${f.station}, 'Washer')`);
    const first = await service.createTicket({ tenantId: f.tenant, stationId: f.station, servicePackageId: f.pkg,
      vehicleCategory: 'BERLINE', washBayId: f.bayA, washerId: washer, clientPhone: '+2250700000003' }, randomUUID());
    if (!first.ok) throw new Error('fixture failed');
    const id = first.ticket.id;
    const app = await buildApp({ config: makeConfig(localTestUrl()), database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier, memberships: makeResolver(f.tenant, [f.station], ['tickets.create', 'tickets.update']),
      neonAuthClient: stubNeonAuthClient, ticketsWritesEnabled: true, logger: false });
    try {
      const headers = authHeaders(f.tenant, f.station);
      const cancel = (payload: object) => app.inject({ method: 'PATCH', url: `/api/v1/app/orders/${id}/status`, headers, payload });
      const cancelled = await cancel({ status: 'ANNULE', cancelReason: 'Client parti' });
      expect(cancelled.statusCode, cancelled.body).toBe(200);
      expect(cancelled.json()).toMatchObject({ status: 'ANNULE', smsLog: null });
      const state = await db.execute(sql`SELECT t.status, t.cancel_reason, b.status AS bay, b.current_ticket_id, w.status AS washer
        FROM wash_tickets t JOIN wash_bays b ON b.id = t.bay_id JOIN washers w ON w.id = t.washer_id WHERE t.id = ${id}`);
      expect(state.rows[0]).toMatchObject({ status: 'ANNULE', cancel_reason: 'Client parti', bay: 'LIBRE', current_ticket_id: null, washer: 'DISPONIBLE' });
      expect((await cancel({ status: 'ANNULE' })).statusCode).toBe(200);
      const cash = new CashService(db);
      await cash.open({ tenantId: f.tenant, stationId: f.station, openingFloatFCFA: 1000, operatorName: 'test', idempotencyKey: randomUUID() });
      await expect(cash.payment({ tenantId: f.tenant, stationId: f.station, ticketId: id, cashReceivedFCFA: 5000, operatorName: 'test', idempotencyKey: randomUUID() }))
        .rejects.toMatchObject({ code: 'TICKET_CANCELLED' });

      const paid = await service.createTicket({ tenantId: f.tenant, stationId: f.station, servicePackageId: f.pkg,
        vehicleCategory: 'BERLINE', washBayId: f.bayB }, randomUUID());
      if (!paid.ok) throw new Error('second fixture failed');
      const transition = (ticketId: string, payload: object) => app.inject({ method: 'PATCH', url: `/api/v1/app/orders/${ticketId}/status`, headers, payload });
      expect((await transition(paid.ticket.id, { status: 'FINITION' })).statusCode).toBe(200);
      expect((await transition(paid.ticket.id, { status: 'PRET_A_ENCAISSER' })).statusCode).toBe(200);
      await cash.payment({ tenantId: f.tenant, stationId: f.station, ticketId: paid.ticket.id, cashReceivedFCFA: 5000, operatorName: 'test', idempotencyKey: randomUUID() });
      const denied = await transition(paid.ticket.id, { status: 'ANNULE' });
      expect(denied.statusCode).toBe(409);
      expect(denied.json().code).toBe('TRANSITION_CONFLICT');
    } finally { await app.close(); }
  });

  it('sérialise les affectations concurrentes sur une baie et un laveur et déduit le stock une fois', async () => {
    const f = await ticketFixture(db, 80), washer = randomUUID(), service = new TicketsService(db);
    await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washer}, ${f.tenant}, ${f.station}, 'Washer')`);
    const a = await service.createTicket({ tenantId: f.tenant, stationId: f.station, servicePackageId: f.pkg, vehicleCategory: 'BERLINE' }, randomUUID());
    const b = await service.createTicket({ tenantId: f.tenant, stationId: f.station, servicePackageId: f.pkg, vehicleCategory: 'BERLINE' }, randomUUID());
    if (!a.ok || !b.ok) throw new Error('fixture failed');
    const app = await buildApp({ config: makeConfig(localTestUrl()), database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier, memberships: makeResolver(f.tenant, [f.station], ['tickets.update']),
      neonAuthClient: stubNeonAuthClient, ticketsWritesEnabled: true, logger: false });
    try {
      const send = (id: string) => app.inject({ method: 'PATCH', url: `/api/v1/app/orders/${id}/status`, headers: authHeaders(f.tenant, f.station), payload: { status: 'EN_LAVAGE', bayId: f.bayA, washerId: washer } });
      const responses = await Promise.all([send(a.ticket.id), send(b.ticket.id)]);
      expect(responses.map(r => r.statusCode).sort()).toEqual([200, 409]);
      expect(responses.find(r => r.statusCode === 409)?.json().code).toBe('BAY_UNAVAILABLE');
      const success = responses.find(r => r.statusCode === 200)!;
      expect((await send(success.json().ticketId)).statusCode).toBe(200);
      const rows = await db.execute(sql`SELECT (SELECT quantity FROM inventory_items WHERE id = ${f.item}) AS stock,
        (SELECT count(*)::int FROM inventory_consumptions WHERE tenant_id = ${f.tenant}) AS consumptions,
        (SELECT count(*)::int FROM wash_tickets WHERE tenant_id = ${f.tenant} AND status = 'EN_LAVAGE') AS active`);
      expect(Number(rows.rows[0]?.stock)).toBe(0.02);
      expect(rows.rows[0]).toMatchObject({ consumptions: 1, active: 1 });
    } finally { await app.close(); }
  });

  it('refuse un laveur déjà réservé et annule toute affectation si le stock manque', async () => {
    const f = await ticketFixture(db, 80), washer = randomUUID(), service = new TicketsService(db);
    await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washer}, ${f.tenant}, ${f.station}, 'Washer')`);
    await db.execute(sql`UPDATE inventory_items SET quantity = 0.050 WHERE id = ${f.item}`);
    const command = { tenantId: f.tenant, stationId: f.station, servicePackageId: f.pkg, vehicleCategory: 'BERLINE', washBayId: f.bayA, washerId: washer };
    const key = randomUUID();
    const failed = await service.createTicket(command, key);
    expect(failed).toMatchObject({ ok: false, failure: { code: 'INVENTORY_UNAVAILABLE' } });
    const before = await db.execute(sql`SELECT (SELECT status FROM wash_bays WHERE id = ${f.bayA}) AS bay,
      (SELECT status FROM washers WHERE id = ${washer}) AS washer,
      (SELECT count(*)::int FROM wash_tickets WHERE tenant_id = ${f.tenant}) AS tickets`);
    expect(before.rows[0]).toMatchObject({ bay: 'LIBRE', washer: 'DISPONIBLE', tickets: 0 });
    await db.execute(sql`UPDATE inventory_items SET quantity = 1 WHERE id = ${f.item}`);
    const created = await service.createTicket(command, key);
    expect(created.ok).toBe(true);
    const denied = await service.createTicket({ ...command, washBayId: f.bayB }, randomUUID());
    expect(denied).toMatchObject({ ok: false, failure: { code: 'WASHER_UNAVAILABLE' } });
    const secondBay = await db.execute(sql`SELECT status, current_ticket_id FROM wash_bays WHERE id = ${f.bayB}`);
    expect(secondBay.rows[0]).toMatchObject({ status: 'LIBRE', current_ticket_id: null });
  });

  it('ne permet pas d’affecter des ressources appartenant à une autre station', async () => {
    const f = await ticketFixture(db), other = randomUUID(), washer = randomUUID(), foreignBay = randomUUID();
    await db.execute(sql`INSERT INTO stations (id, tenant_id, name) VALUES (${other}, ${f.tenant}, 'Other')`);
    await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washer}, ${f.tenant}, ${other}, 'Other')`);
    await db.execute(sql`INSERT INTO wash_bays (id, tenant_id, station_id, name) VALUES (${foreignBay}, ${f.tenant}, ${other}, 'Other')`);
    const service = new TicketsService(db);
    const cmd = { tenantId: f.tenant, stationId: f.station, servicePackageId: f.pkg, vehicleCategory: 'BERLINE' };
    expect(await service.createTicket({ ...cmd, washBayId: foreignBay }, randomUUID())).toMatchObject({ ok: false, failure: { code: 'BAY_UNAVAILABLE' } });
    expect(await service.createTicket({ ...cmd, washBayId: f.bayA, washerId: washer }, randomUUID())).toMatchObject({ ok: false, failure: { code: 'WASHER_UNAVAILABLE' } });
    const count = await db.execute(sql`SELECT count(*)::int AS total FROM wash_tickets WHERE tenant_id = ${f.tenant}`);
    expect(count.rows[0]?.total).toBe(0);
  });


  it('ne réserve pas simultanément le même laveur pour deux baies', async () => {
    const f = await ticketFixture(db), washer = randomUUID(), service = new TicketsService(db);
    await db.execute(sql`INSERT INTO washers (id, tenant_id, station_id, full_name) VALUES (${washer}, ${f.tenant}, ${f.station}, 'Washer')`);
    const cmd = { tenantId: f.tenant, stationId: f.station, servicePackageId: f.pkg, vehicleCategory: 'BERLINE', washerId: washer };
    const results = await Promise.all([
      service.createTicket({ ...cmd, washBayId: f.bayA }, randomUUID()),
      service.createTicket({ ...cmd, washBayId: f.bayB }, randomUUID()),
    ]);
    expect(results.filter(r => r.ok)).toHaveLength(1);
    expect(results.filter(r => !r.ok)).toMatchObject([{ ok: false, failure: { code: 'WASHER_UNAVAILABLE' } }]);
    const state = await db.execute(sql`SELECT count(*)::int AS total FROM wash_bays WHERE tenant_id = ${f.tenant} AND status = 'OCCUPEE'`);
    expect(state.rows[0]?.total).toBe(1);
  });


  it('met une baie vide en maintenance sans libérer une baie occupée', async () => {
    const f = await ticketFixture(db), service = new TicketsService(db);
    const app = await buildApp({ config: makeConfig(localTestUrl()), database: { health: { ping: async () => undefined }, db },
      tokenVerifier: stubTokenVerifier, memberships: makeResolver(f.tenant, [f.station], ['tickets.update']),
      neonAuthClient: stubNeonAuthClient, ticketsWritesEnabled: true, logger: false });
    try {
      const patch = (id: string, status: string) => app.inject({ method: 'PATCH', url: `/api/v1/app/bays/${id}`, headers: authHeaders(f.tenant, f.station), payload: { status } });
      expect((await patch(f.bayA, 'MAINTENANCE')).statusCode).toBe(200);
      expect((await patch(f.bayA, 'MAINTENANCE')).statusCode).toBe(200);
      expect((await patch(f.bayA, 'OCCUPEE')).statusCode).toBe(400);
      const command = { tenantId: f.tenant, stationId: f.station, servicePackageId: f.pkg, vehicleCategory: 'BERLINE', washBayId: f.bayA };
      expect(await service.createTicket(command, randomUUID())).toMatchObject({ ok: false, failure: { code: 'BAY_UNAVAILABLE' } });
      expect((await patch(f.bayA, 'LIBRE')).statusCode).toBe(200);
      const created = await service.createTicket(command, randomUUID());
      expect(created.ok).toBe(true);
      expect((await patch(f.bayA, 'LIBRE')).json().code).toBe('BAY_UNAVAILABLE');
      expect((await patch(randomUUID(), 'LIBRE')).statusCode).toBe(404);
      const bay = await db.execute(sql`SELECT status, current_ticket_id FROM wash_bays WHERE id = ${f.bayA}`);
      expect(bay.rows[0]).toMatchObject({ status: 'OCCUPEE', current_ticket_id: expect.any(String) });
    } finally { await app.close(); }
  });

});
