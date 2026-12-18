import { expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { authHeaders, makeConfig, makeResolver, stubNeonAuthClient, stubTokenVerifier } from './cash-integration-helpers.js';

it('exige une authentification, une station autorisée et tickets.create avant toute écriture', async () => {
  const app = await buildApp({ config: makeConfig('postgresql://invalid/test'), database: { health: { ping: async () => undefined } },
    memberships: makeResolver('tenant', ['station'], []), tokenVerifier: stubTokenVerifier, neonAuthClient: stubNeonAuthClient,
    ticketsWritesEnabled: true, logger: false });
  const payload = { licensePlate: 'ABC', vehicleModel: 'Car', category: 'BERLINE', clientName: 'Client', clientPhone: '', packageId: 'pkg', extraOptionIds: [] };
  try {
    const send = (headers: Record<string, string>) => app.inject({ method: 'POST', url: '/api/v1/app/orders', headers, payload });
    expect((await send({})).statusCode).toBe(401);
    expect((await send(authHeaders('tenant', 'station', 'key'))).statusCode).toBe(403);
    expect((await send(authHeaders('other-tenant', 'station', 'key'))).statusCode).toBe(403);
    expect((await send(authHeaders('tenant', 'other-station', 'key'))).statusCode).toBe(403);
    const patch = (url: string, payload: object) => app.inject({ method: 'PATCH', url,
      headers: authHeaders('tenant', 'station'), payload });
    expect((await patch('/api/v1/app/orders/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/status', { status: 'FINITION' })).statusCode).toBe(403);
    expect((await patch('/api/v1/app/bays/aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', { status: 'LIBRE' })).statusCode).toBe(403);
  } finally { await app.close(); }
});
