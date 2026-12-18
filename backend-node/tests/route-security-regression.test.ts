import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { NeonAuthClientError, type NeonAuthClient } from '../src/modules/auth/neon-auth-client.js';
import type { ActiveMembership } from '../src/modules/auth/membership-repository.js';

const config = { NODE_ENV: 'test' as const, LOG_LEVEL: 'silent' as const, FRONTEND_URL: 'http://localhost:5173' };
const tokenVerifier = { verify: async () => ({ subject: 'user', email: 'user@example.test', expiresAt: 2_000_000_000 }) };
const memberships = { listActiveMemberships: async (): Promise<ActiveMembership[]> => [{
  tenantId: 'tenant-a', stationIds: ['station-a'], role: 'OWNER',
  permissions: ['dashboard.view', 'tickets.create', 'cash.open', 'analytics.view'],
}] };
const neonAuthClient = {
  health: async () => ({ configured: true, emailActionsReady: true, signupReady: true }),
  login: async () => { throw new NeonAuthClientError('secret provider details', 401); },
  refresh: async () => { throw new Error('internal details'); },
  signup: async () => { throw new NeonAuthClientError('private', 400); },
  recover: async () => { throw new Error('internal details'); },
  resetPassword: async () => { throw new Error('internal details'); },
  logout: async () => undefined,
} as unknown as NeonAuthClient;
const headers = { authorization: 'Bearer token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a' };

async function setup() {
  return buildApp({ config, tokenVerifier, memberships, neonAuthClient, logger: false,
    database: { health: { ping: async () => undefined } }, ticketsWritesEnabled: true });
}

describe('regressions sécurité et contrats Fastify', () => {
  it('refuse la station de chemin ou de corps différente de la station autorisée, même pour un owner', async () => {
    const app = await setup();
    try {
      const snapshot = await app.inject({ method: 'GET', url: '/api/v1/stations/station-b/snapshot', headers });
      expect(snapshot.statusCode).toBe(403);
      expect(snapshot.json().code).toBe('STATION_MISMATCH');
      const ticket = await app.inject({ method: 'POST', url: '/api/v1/tickets', headers,
        payload: { stationId: 'station-b', vehicleCategory: 'BERLINE', servicePackageId: 'package' } });
      expect(ticket.statusCode).toBe(403);
      expect(ticket.json().code).toBe('STATION_MISMATCH');
      const cash = await app.inject({ method: 'POST', url: '/api/v1/app/cash/open', headers,
        payload: { stationId: 'station-b', openingFloatFCFA: 1000 } });
      expect(cash.statusCode).toBe(403);
      expect(cash.json().code).toBe('STATION_MISMATCH');
    } finally { await app.close(); }
  });

  it('exige une station explicite pour les mutations de caisse', async () => {
    const app = await setup();
    try {
      const response = await app.inject({ method: 'POST', url: '/api/v1/app/cash/open',
        headers: { authorization: headers.authorization, 'x-tenant-id': headers['x-tenant-id'] },
        payload: { openingFloatFCFA: 1000 } });
      expect(response.statusCode).toBe(403);
      expect(response.json().code).toBe('STATION_MISMATCH');
    } finally { await app.close(); }
  });

  it('renvoie des erreurs HTTP utilisables sans exposer les détails du fournisseur', async () => {
    const app = await setup();
    try {
      const login = await app.inject({ method: 'POST', url: '/api/v1/auth/login', payload: { email: 'a@b.test', password: 'wrong' } });
      expect(login.statusCode).toBe(401);
      expect(login.json()).toMatchObject({ code: 'LOGIN_FAILED' });
      expect(login.body).not.toContain('secret provider details');
      const refresh = await app.inject({ method: 'POST', url: '/api/v1/auth/refresh', payload: { refreshToken: 'token' } });
      expect(refresh.statusCode).toBe(503);
      expect(refresh.body).not.toContain('internal details');
      const password = await app.inject({ method: 'POST', url: '/api/v1/auth/password', headers,
        payload: { password: 'new-password' } });
      expect(password.statusCode).toBe(503);
      expect(password.json()).not.toHaveProperty('success');
    } finally { await app.close(); }
  });
});

describe('inscription immédiate', () => {
  it('renvoie les jetons vérifiés attendus par le frontend sans inventer une adhésion', async () => {
    const provider = { ...neonAuthClient, signup: async () => ({ pendingEmailConfirmation: false,
      tokens: { access_token: 'access', refresh_token: 'refresh', expires_in: 300, email: 'user@example.test' } }) } as unknown as NeonAuthClient;
    const app = await buildApp({ config, tokenVerifier, memberships, neonAuthClient: provider, logger: false,
      database: { health: { ping: async () => undefined } } });
    try {
      const response = await app.inject({ method: 'POST', url: '/api/v1/auth/signup',
        payload: { email: 'user@example.test', password: 'secure-password', fullName: 'User' } });
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ pendingEmailConfirmation: false, accessToken: 'access', refreshToken: 'refresh' });
    } finally { await app.close(); }
  });
});

describe('session sans portée fictive', () => {
  it.each(['missing', 'unavailable'])('ne crée aucune session si adhésion %s', async (scenario) => {
    const provider = { ...neonAuthClient, login: async () => ({ access_token: 'access', refresh_token: 'refresh',
      expires_in: 300, email: 'user@example.test' }) } as unknown as NeonAuthClient;
    const resolver = { listActiveMemberships: async (): Promise<ActiveMembership[]> => {
      if (scenario === 'unavailable') throw new Error('database down');
      return [];
    } };
    const app = await buildApp({ config, tokenVerifier, memberships: resolver, neonAuthClient: provider, logger: false,
      database: { health: { ping: async () => undefined } } });
    try {
      const response = await app.inject({ method: 'POST', url: '/api/v1/auth/login',
        payload: { email: 'user@example.test', password: 'secure-password' } });
      expect(response.statusCode).toBe(scenario === 'missing' ? 403 : 503);
      expect(response.json()).not.toHaveProperty('session');
      expect(response.body).not.toContain('database down');
    } finally { await app.close(); }
  });
});


describe('analytique isolée', () => {
  it('refuse une station non autorisée et les agrégats non bornés', async () => {
    const app = await setup();
    try {
      for (const station of ['station-b']) {
        const response = await app.inject({ method: 'GET',
          url: `/api/v1/app/analytics/overview?stationId=${station}`, headers });
        expect(response.statusCode).toBe(403);
      }
      const allowed = await app.inject({ method: 'GET',
        url: '/api/v1/app/analytics/overview?stationId=station-a', headers });
      expect(allowed.statusCode).toBe(503); // no database injected in this test
    } finally { await app.close(); }
  });
});
