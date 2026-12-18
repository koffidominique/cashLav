import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { AuthenticationError } from '../src/modules/auth/token-verifier.js';
import { NeonAuthClient } from '../src/modules/auth/neon-auth-client.js';
import type { ActiveMembership } from '../src/modules/auth/membership-repository.js';

const config = {
  NODE_ENV: 'test' as const,
  LOG_LEVEL: 'silent' as const,
  FRONTEND_URL: 'http://localhost:5173',
};

const tokenVerifier = {
  verify: async (token: string) => {
    if (token !== 'valid-token') throw new AuthenticationError();
    return { subject: 'user-a', email: 'user@example.invalid', expiresAt: 2_000_000_000 };
  },
};

const memberships = (permissions: string[], stationIds = ['station-a']) => ({
  listActiveMemberships: async (): Promise<ActiveMembership[]> => [
    {
      tenantId: 'tenant-a',
      stationIds,
      role: 'CASHIER',
      permissions: permissions as ActiveMembership['permissions'],
    },
  ],
});

const neonAuthClient = {
  health: async () => ({ configured: true, emailActionsReady: true, signupReady: true }),
  login: async () => { throw new Error('not used'); },
  signup: async () => { throw new Error('not used'); },
  refresh: async () => { throw new Error('not used'); },
  recover: async () => ({ message: '' }),
  resetPassword: async () => undefined,
  logout: async () => undefined,
} as unknown as NeonAuthClient;

const headers = {
  authorization: 'Bearer valid-token',
  'x-tenant-id': 'tenant-a',
  'x-station-id': 'station-a',
};

describe('onboarding verifies the access token', () => {
  it('returns a session only for a verifiable token with an active membership', async () => {
    const app = await buildApp({
      config,
      database: { health: { ping: async () => undefined } },
      tokenVerifier,
      memberships: memberships(['dashboard.view']),
      neonAuthClient,
      logger: false,
    });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/onboarding',
        payload: {
          companyName: 'ServL',
          stationName: 'Station A',
          commune: 'Douala',
          accessToken: 'valid-token',
          refreshToken: 'refresh-token',
        },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().session).toMatchObject({
        tenantId: 'tenant-a',
        stationId: 'station-a',
        actorRole: 'CASHIER',
      });
    } finally {
      await app.close();
    }
  });

  it('rejects an unverifiable onboarding token without issuing a session', async () => {
    const app = await buildApp({
      config,
      database: { health: { ping: async () => undefined } },
      tokenVerifier,
      memberships: memberships(['dashboard.view']),
      neonAuthClient,
      logger: false,
    });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/onboarding',
        payload: {
          companyName: 'ServL',
          stationName: 'Station A',
          commune: 'Douala',
          accessToken: 'bad-token',
          refreshToken: 'refresh-token',
        },
      });
      expect(response.statusCode).toBe(401);
      expect(response.json().code).toBe('ONBOARDING_FAILED');
      expect(response.json()).not.toHaveProperty('session');
    } finally {
      await app.close();
    }
  });
});

describe('station snapshot reads the database', () => {
  it('returns the active station for the authorized tenant', async () => {
    const db = {
      execute: async () => ({
        rows: [
          {
            id: 'station-a',
            tenant_id: 'tenant-a',
            name: 'Station A',
            address: 'Douala',
            phone: '+237000000000',
            is_active: true,
          },
        ],
      }),
    };
    const app = await buildApp({
      config,
      database: { health: { ping: async () => undefined }, db: db as never },
      tokenVerifier,
      memberships: memberships(['dashboard.view']),
      neonAuthClient,
      logger: false,
    });
    try {
      const response = await app.inject({
        method: 'GET',
        url: '/api/v1/stations/station-a/snapshot',
        headers,
      });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ stationId: 'station-a', status: 'online' });
      expect(response.json().station.name).toBe('Station A');
    } finally {
      await app.close();
    }
  });
});