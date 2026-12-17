import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { AuthenticationError } from '../src/modules/auth/token-verifier.js';

const config = { NODE_ENV: 'test' as const, LOG_LEVEL: 'silent' as const, FRONTEND_URL: 'http://localhost:5173' };
const tokenVerifier = {
  verify: async (token: string) => {
    if (token !== 'valid') throw new AuthenticationError();
    return { subject: 'user-a', expiresAt: 2_000_000_000 };
  },
};
const memberships = {
  listActiveMemberships: async () => [{
    tenantId: 'tenant-a', stationIds: ['station-a'], role: 'CASHIER' as const,
    permissions: ['tickets.create' as const],
  }],
};
const headers = { authorization: 'Bearer valid', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a' };

describe('ticket route without verified persistence', () => {
  it('returns 503 instead of an invented successful ticket, even with a database', async () => {
    const transaction = vi.fn(async () => undefined);
    const app = await buildApp({ config, tokenVerifier, memberships, logger: false,
      database: { health: { ping: async () => undefined }, db: { transaction } },
    });
    try {
      for (const payload of [{ stationId: 'station-a', vehicleCategory: 'BERLINE', servicePackageId: 'pkg' }, {}]) {
        const response = await app.inject({ method: 'POST', url: '/api/v1/tickets', headers, payload });
        expect(response.statusCode).toBe(503);
        expect(response.json().code).toBe('TICKETS_UNAVAILABLE');
        expect(response.json()).not.toHaveProperty('id');
      }
      expect(transaction).not.toHaveBeenCalled();
    } finally {
      await app.close();
    }
  });

  it('still requires authentication and tenant membership before returning availability', async () => {
    const app = await buildApp({ config, tokenVerifier, memberships, logger: false,
      database: { health: { ping: async () => undefined } },
    });
    try {
      const anonymous = await app.inject({ method: 'POST', url: '/api/v1/tickets', payload: {} });
      const foreign = await app.inject({ method: 'POST', url: '/api/v1/tickets',
        headers: { ...headers, 'x-tenant-id': 'tenant-b' }, payload: {} });
      expect(anonymous.statusCode).toBe(401);
      expect(foreign.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
