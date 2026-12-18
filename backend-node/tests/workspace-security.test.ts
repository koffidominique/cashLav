import { expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { makeConfig, stubNeonAuthClient, stubTokenVerifier } from './cash-integration-helpers.js';

it('un workspace indisponible ne fournit pas de données même avec la permission workspace', async () => {
  const app = await buildApp({ config: makeConfig('postgresql://example.invalid/test'), logger: false,
    database: { health: { ping: async () => undefined } }, tokenVerifier: stubTokenVerifier,
    memberships: { listActiveMemberships: async () => [{ tenantId: 'tenant-a', stationIds: ['station-a'],
      role: 'OWNER', permissions: ['workspace.view'] }] }, neonAuthClient: stubNeonAuthClient });
  try {
    const response = await app.inject({ method: 'GET', url: '/api/v1/app/workspace',
      headers: { authorization: 'Bearer test-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a' } });
    expect(response.statusCode).toBe(503);
    expect(response.json().code).toBe('DATABASE_UNAVAILABLE');
  } finally { await app.close(); }
});
