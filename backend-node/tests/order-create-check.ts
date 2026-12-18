import { expect } from 'vitest';
import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/pglite';
import { isWorkspaceSnapshot } from '../../src/lib/api/core.ts';
import { buildApp } from '../src/app.js';

export async function checkSimpleOrder(app: Awaited<ReturnType<typeof buildApp>>, db: ReturnType<typeof drizzle>, subject: string) {
    const membership = await db.execute(sql`SELECT tenant_id, station_id FROM erp_memberships WHERE user_id = ${subject}`);
    const tenant = String(membership.rows[0]?.tenant_id), station = String(membership.rows[0]?.station_id);
    await db.execute(sql`INSERT INTO service_packages (id, tenant_id, name, prices_fcfa) VALUES ('order-package', ${tenant}, 'Simple', '{"BERLINE":5000}'::jsonb)`);
    const headers = { authorization: 'Bearer valid', 'x-tenant-id': tenant, 'x-station-id': station, 'idempotency-key': 'order-create-test' };
    const payload = { licensePlate: 'AB-123-CI', vehicleModel: 'Modèle', category: 'BERLINE', clientName: 'Client', clientPhone: '', packageId: 'order-package', extraOptionIds: [] };
    const send = (body: object, h = headers) => app.inject({ method: 'POST', url: '/api/v1/app/orders', headers: h, payload: body });
    const first = await send(payload);
    expect(first.statusCode, first.body).toBe(201);
    expect(isWorkspaceSnapshot(first.json().workspace)).toBe(true);
    const ticket = first.json().workspace.tickets.find((t: { id: string }) => t.id === first.json().ticketId);
    expect(ticket).toMatchObject({ licensePlate: 'AB-123-CI', vehicleModel: 'Modèle', totalFCFA: 5000 });
    const replay = await send(payload);
    expect(replay.statusCode).toBe(201);
    expect(replay.json().ticketId).toBe(first.json().ticketId);
    expect((await send({ ...payload, vehicleModel: 'Autre' })).statusCode).toBe(409);

    // Options: an unknown station option is refused, a real one is priced.
    const missingOption = await send({ ...payload, extraOptionIds: ['ghost-option'] }, { ...headers, 'idempotency-key': 'missing-option-test' });
    expect(missingOption.statusCode, missingOption.body).toBe(409);
    expect(missingOption.json().code).toBe('ORDER_OPTIONS_UNAVAILABLE');
    const optionId = '11111111-1111-4111-8111-111111111111';
    await db.execute(sql`INSERT INTO services (id, tenant_id, station_id, name, price_fcfa) VALUES (${optionId}, ${tenant}, ${station}, 'Cire', 500)`);
    const withOption = await send({ ...payload, extraOptionIds: [optionId] }, { ...headers, 'idempotency-key': 'order-option-test' });
    expect(withOption.statusCode, withOption.body).toBe(201);
    const optionTicket = withOption.json().workspace.tickets.find((t: { id: string }) => t.id === withOption.json().ticketId);
    expect(optionTicket).toMatchObject({ optionsPriceFCFA: 500, totalFCFA: 5500, extraOptions: ['Cire'] });

    expect((await send({ ...payload, washerId: 'someone' })).statusCode).toBe(400);
    expect((await send({ ...payload, stationId: 'other' })).statusCode).toBe(400);
    expect((await send(payload, { ...headers, 'x-station-id': '00000000-0000-4000-8000-000000000001' })).statusCode).toBe(403);
    expect((await send(payload, { ...headers, 'idempotency-key': '' })).statusCode).toBe(400);

    // Loyalty: unknown entitlement fails closed, enabled entitlement prices and creates the CRM row.
    await db.execute(sql`UPDATE subscription_plans SET entitlements = NULL WHERE code = 'STARTER'`);
    const unknown = await send(payload, { ...headers, 'idempotency-key': 'loyalty-unknown-test' });
    expect(unknown.statusCode, unknown.body).toBe(409);
    expect(unknown.json().code).toBe('LOYALTY_UNAVAILABLE');
    await db.execute(sql`UPDATE subscription_plans SET updated_at = NOW(),
      entitlements = '{"maxStations":1,"maxUsers":5,"allowCrossStationAnalytics":false,"allowInventoryModule":true,"allowLoyaltyCRM":true,"allowCompensatingRefunds":false}'::jsonb
      WHERE code = 'STARTER'`);
    const loyalty = await send(payload, { ...headers, 'idempotency-key': 'loyalty-enabled-test' });
    expect(loyalty.statusCode, loyalty.body).toBe(201);
    const customer = await db.execute(sql`SELECT wash_count, total_spent_fcfa FROM customers_loyalty
      WHERE tenant_id = ${tenant} AND license_plate = 'AB-123-CI'`);
    expect(customer.rows[0]).toMatchObject({ wash_count: 0, total_spent_fcfa: 0 });
    await db.execute(sql`UPDATE subscription_plans SET updated_at = NOW(),
      entitlements = '{"maxStations":1,"maxUsers":5,"allowCrossStationAnalytics":false,"allowInventoryModule":true,"allowLoyaltyCRM":false,"allowCompensatingRefunds":false}'::jsonb
      WHERE code = 'STARTER'`);
    expect((await send(payload, { ...headers, authorization: '' })).statusCode).toBe(401);
    await db.execute(sql`UPDATE tenants SET slug = NULL WHERE id = ${tenant}`);
    const committed = await send(payload, { ...headers, 'idempotency-key': 'order-refresh-fail' });
    expect(committed.statusCode, committed.body).toBe(201);
    expect(committed.json()).toMatchObject({ workspaceRefreshRequired: true, ticketId: expect.any(String) });
    await db.execute(sql`UPDATE tenants SET slug = 'company-restored' WHERE id = ${tenant}`);
    const count = await db.execute(sql`SELECT count(*)::int AS total FROM wash_tickets WHERE tenant_id = ${tenant}`);
    expect(count.rows[0]?.total).toBe(4);
}
