import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { AuthenticationError } from '../src/modules/auth/token-verifier.js';
import { requirePermission } from '../src/plugins/authentication.js';
import { NeonAuthClient } from '../src/modules/auth/neon-auth-client.js';

const config = { NODE_ENV: 'test' as const, LOG_LEVEL: 'silent' as const, FRONTEND_URL: 'http://localhost:5173' };
const tokenVerifier = { verify: async (token: string) => {
  if (token !== 'trusted-token') throw new AuthenticationError();
  return { subject: 'auth-user-1', email: 'user@example.invalid', expiresAt: 2_000_000_000 };
} };
const memberships = { listActiveMemberships: async () => [] };
const neonAuthClient = { health: async () => ({ configured: true, emailActionsReady: true, signupReady: true }), login: async () => { throw new Error('not used'); }, signup: async () => { throw new Error('not used'); }, refresh: async () => { throw new Error('not used'); }, recover: async () => ({ message: '' }), resetPassword: async () => undefined, logout: async () => undefined } as unknown as NeonAuthClient;
const database = (ping: () => Promise<void> = async () => undefined) => ({ health: { ping } });

describe('Fastify foundation routes', () => {
  it('requires a bearer token and returns only a verified identity', async () => {
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships, neonAuthClient, logger: false });
    const absent = await app.inject({ method: 'GET', url: '/api/v1/auth/identity' });
    expect(absent.statusCode).toBe(401);
    const present = await app.inject({ method: 'GET', url: '/api/v1/auth/identity', headers: { authorization: 'Bearer trusted-token' } });
    expect(present.statusCode).toBe(200);
    expect(present.json()).toEqual({ subject: 'auth-user-1', email: 'user@example.invalid', expiresAt: 2_000_000_000 });
    await app.close();
  });

  it('resolves current memberships and refuses users with no active membership', async () => {
    const repository = { listActiveMemberships: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ tenantId: 'tenant-a', stationIds: ['station-a'], role: 'CASHIER', permissions: ['cash.collect'] }]) };
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships: repository, neonAuthClient, logger: false });
    const empty = await app.inject({ method: 'GET', url: '/api/v1/auth/session', headers: { authorization: 'Bearer trusted-token' } });
    expect(empty.statusCode).toBe(403);
    expect(empty.json()).toMatchObject({ code: 'NO_ACTIVE_MEMBERSHIP' });
    const response = await app.inject({ method: 'GET', url: '/api/v1/auth/session', headers: { authorization: 'Bearer trusted-token' } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ session: { email: 'user@example.invalid', tenantId: 'tenant-a', stationId: 'station-a', actorRole: 'CASHIER' } });
    await app.close();
  });

  it('returns 503 rather than trusting token roles when membership storage fails', async () => {
    const repository = { listActiveMemberships: vi.fn().mockRejectedValue(new Error('legacy table missing')) };
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships: repository, neonAuthClient, logger: false });
    const response = await app.inject({ method: 'GET', url: '/api/v1/auth/session', headers: { authorization: 'Bearer trusted-token' } });
    expect(response.statusCode).toBe(503);
    expect(response.json()).not.toHaveProperty('role');
    await app.close();
  });

  it('guards routes using live membership data and rejects client role claims', async () => {
    const repository = { listActiveMemberships: vi.fn().mockResolvedValue([{ tenantId: 'tenant-a', stationIds: ['station-a'], role: 'CASHIER', permissions: ['cash.collect'] }]) };
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships: repository, neonAuthClient, logger: false });
    app.get('/protected-test', { preHandler: [app.authenticate, requirePermission(repository, 'cash.collect')] }, async () => ({ ok: true }));
    const allowed = await app.inject({ method: 'GET', url: '/protected-test', headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a', 'x-actor-role': 'SUPERADMIN' } });
    expect(allowed.statusCode).toBe(200);
    const denied = await app.inject({ method: 'GET', url: '/protected-test', headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-b', 'x-actor-role': 'SUPERADMIN' } });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe('STATION_MISMATCH');
    expect(repository.listActiveMemberships).toHaveBeenCalledTimes(2);
    await app.close();
  });

  it('reports liveness without touching PostgreSQL', async () => {
    const ping = vi.fn(async () => undefined);
    const app = await buildApp({ config, database: database(ping), tokenVerifier, memberships, neonAuthClient, logger: false });
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(ping).not.toHaveBeenCalled();
    await app.close();
  });

  it('reports readiness only after a successful Drizzle query', async () => {
    const ping = vi.fn(async () => undefined);
    const app = await buildApp({ config, database: database(ping), tokenVerifier, memberships, neonAuthClient, logger: false });
    const response = await app.inject({ method: 'GET', url: '/ready' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ready: true });
    expect(ping).toHaveBeenCalledOnce();
    await app.close();
  });

  it('returns unavailable when PostgreSQL cannot be reached', async () => {
    const app = await buildApp({ config, database: database(() => Promise.reject(new Error('offline'))), tokenVerifier, memberships, neonAuthClient, logger: false });
    const response = await app.inject({ method: 'GET', url: '/ready' });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ ready: false });
    await app.close();
  });
});

describe('Business route RBAC guards', () => {
  const base = {
    config,
    database: database(),
    tokenVerifier,
    neonAuthClient,
    logger: false,
  };
  const membershipsFor = () => ({
    listActiveMemberships: vi.fn().mockResolvedValue([
      {
        tenantId: 'tenant-a',
        stationIds: ['station-a'],
        role: 'CASHIER',
        permissions: ['tickets.create', 'tickets.view'],
      },
    ]),
  });

  it('rejects ticket creation without valid tenant/station scope headers', async () => {
    const repository = membershipsFor();
    const app = await buildApp({ ...base, memberships: repository });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets',
      headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-b', 'x-station-id': 'station-a' },
      payload: { tenantId: 'tenant-b', stationId: 'station-a', vehicleCategory: 'VOITURE', servicePackageId: 'pkg-1' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('TENANT_SCOPE_DENIED');
    expect(repository.listActiveMemberships).toHaveBeenCalled();
    await app.close();
  });

  it('rejects ticket creation when the permission is missing', async () => {
    const repository = {
      listActiveMemberships: vi.fn().mockResolvedValue([
        { tenantId: 'tenant-a', stationIds: ['station-a'], role: 'CASHIER', permissions: ['tickets.view'] },
      ]),
    };
    const app = await buildApp({ ...base, memberships: repository });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets',
      headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a' },
      payload: { tenantId: 'tenant-a', stationId: 'station-a', vehicleCategory: 'VOITURE', servicePackageId: 'pkg-1' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('PERMISSION_DENIED');
    await app.close();
  });

  it('rejects station snapshot without a token or outside station scope', async () => {
    const repository = membershipsFor();
    const app = await buildApp({ ...base, memberships: repository });
    const absent = await app.inject({ method: 'GET', url: '/api/v1/stations/station-a/snapshot' });
    expect(absent.statusCode).toBe(401);
    const denied = await app.inject({
      method: 'GET',
      url: '/api/v1/stations/station-b/snapshot',
      headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-b' },
    });
    expect(denied.statusCode).toBe(403);
    expect(denied.json().code).toBe('STATION_MISMATCH');
    await app.close();
  });
});

describe('Analytics overview route', () => {
  const fakeDb = { execute: async () => ({ rows: [] }) } as never;
  const analyticsMemberships = () => ({
    listActiveMemberships: vi.fn().mockResolvedValue([
      {
        tenantId: 'tenant-a',
        stationIds: ['station-a'],
        role: 'CASHIER',
        permissions: ['analytics.view'],
      },
    ]),
  });
  const ownerMemberships = () => ({
    listActiveMemberships: vi.fn().mockResolvedValue([
      {
        tenantId: 'tenant-a',
        stationIds: [],
        role: 'OWNER',
        permissions: ['analytics.view'],
      },
    ]),
  });

  it('rejects anonymous and out-of-tenant requests', async () => {
    const repository = analyticsMemberships();
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships: repository, neonAuthClient, logger: false });
    const anonymous = await app.inject({ method: 'GET', url: '/api/v1/app/analytics/overview?tenantId=tenant-a', headers: { 'x-tenant-id': 'tenant-a' } });
    expect(anonymous.statusCode).toBe(401);
    const foreign = await app.inject({ method: 'GET', url: '/api/v1/app/analytics/overview?tenantId=tenant-b', headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-b', 'x-station-id': 'station-a' } });
    expect(foreign.statusCode).toBe(403);
    expect(foreign.json().code).toBe('TENANT_SCOPE_DENIED');
    await app.close();
  });

  it('refuses cashier cross-station scope (ALL) like the Go handler', async () => {
    const repository = analyticsMemberships();
    const app = await buildApp({ config, database: { health: { ping: async () => undefined }, db: fakeDb }, tokenVerifier, memberships: repository, neonAuthClient, logger: false });
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/app/analytics/overview?tenantId=tenant-a&station=ALL',
      headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('CROSS_STATION_DENIED');
    await app.close();
  });

  it('returns server-computed overview for an authorized station scope', async () => {
    const repository = analyticsMemberships();
    const app = await buildApp({ config, database: { health: { ping: async () => undefined }, db: fakeDb }, tokenVerifier, memberships: repository, neonAuthClient, logger: false });
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/app/analytics/overview?tenantId=tenant-a&stationId=station-a&period=7d',
      headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a' },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(body.scope).toBe('station');
    expect(body.period).toBe('7d');
    expect(body.stationId).toBe('station-a');
    expect(Number.isInteger(body.kpis.generatedRevenueFCFA)).toBe(true);
    expect(Array.isArray(body.stationComparison)).toBe(true);
    await app.close();
  });

  it('allows OWNER cross-station scope bounded by membership', async () => {
    const repository = ownerMemberships();
    const app = await buildApp({ config, database: { health: { ping: async () => undefined }, db: fakeDb }, tokenVerifier, memberships: repository, neonAuthClient, logger: false });
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/app/analytics/overview?tenantId=tenant-a&station=ALL',
      headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a' },
    });
    expect(response.statusCode).toBe(200);
    expect(response.json().scope).toBe('tenant');
    await app.close();
  });
});

describe('Ticket creation scope', () => {
  const base = { config, database: database(), tokenVerifier, logger: false };
  const cashier = () => ({
    listActiveMemberships: vi.fn().mockResolvedValue([
      {
        tenantId: 'tenant-a',
        stationIds: ['station-a'],
        role: 'CASHIER',
        permissions: ['tickets.create'],
      },
    ]),
  });

  it('rejects cross-station ticket creation even within the right tenant', async () => {
    const repository = cashier();
    const app = await buildApp({
      ...base,
      database: { health: { ping: async () => undefined }, db: { execute: async () => ({ rows: [] }) } as never },
      memberships: repository,
    });
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/tickets',
      headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a' },
      payload: { tenantId: 'tenant-a', stationId: 'station-b', vehicleCategory: 'VOITURE', servicePackageId: 'pkg-1' },
    });
    expect(response.statusCode).toBe(403);
    expect(response.json().code).toBe('STATION_MISMATCH');
    expect(repository.listActiveMemberships).toHaveBeenCalled();
    await app.close();
  });
});
