import { describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { AuthenticationError } from '../src/modules/auth/token-verifier.js';
import { requirePermission } from '../src/plugins/authentication.js';

const config = { NODE_ENV: 'test' as const, LOG_LEVEL: 'silent' as const, FRONTEND_URL: 'http://localhost:5173' };
const tokenVerifier = { verify: async (token: string) => {
  if (token !== 'trusted-token') throw new AuthenticationError();
  return { subject: 'auth-user-1', email: 'user@example.invalid', expiresAt: 2_000_000_000 };
} };
const memberships = { listActiveMemberships: async () => [] };
const database = (ping: () => Promise<void> = async () => undefined) => ({ health: { ping } });

describe('Fastify foundation routes', () => {
  it('requires a bearer token and returns only a verified identity', async () => {
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships, logger: false });
    const absent = await app.inject({ method: 'GET', url: '/api/v1/auth/identity' });
    expect(absent.statusCode).toBe(401);
    const present = await app.inject({ method: 'GET', url: '/api/v1/auth/identity', headers: { authorization: 'Bearer trusted-token' } });
    expect(present.statusCode).toBe(200);
    expect(present.json()).toEqual({ subject: 'auth-user-1', email: 'user@example.invalid', expiresAt: 2_000_000_000 });
    await app.close();
  });

  it('resolves current memberships and refuses users with no active membership', async () => {
    const repository = { listActiveMemberships: vi.fn().mockResolvedValueOnce([]).mockResolvedValueOnce([{ tenantId: 'tenant-a', stationIds: ['station-a'], role: 'CASHIER', permissions: ['cash.collect'] }]) };
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships: repository, logger: false });
    const empty = await app.inject({ method: 'GET', url: '/api/v1/auth/session', headers: { authorization: 'Bearer trusted-token' } });
    expect(empty.statusCode).toBe(403);
    expect(empty.json()).toMatchObject({ code: 'NO_ACTIVE_MEMBERSHIP' });
    const response = await app.inject({ method: 'GET', url: '/api/v1/auth/session', headers: { authorization: 'Bearer trusted-token' } });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ authenticated: true, user: { id: 'auth-user-1' }, memberships: [{ role: 'CASHIER', permissions: ['cash.collect'] }] });
    await app.close();
  });

  it('returns 503 rather than trusting token roles when membership storage fails', async () => {
    const repository = { listActiveMemberships: vi.fn().mockRejectedValue(new Error('legacy table missing')) };
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships: repository, logger: false });
    const response = await app.inject({ method: 'GET', url: '/api/v1/auth/session', headers: { authorization: 'Bearer trusted-token' } });
    expect(response.statusCode).toBe(503);
    expect(response.json()).not.toHaveProperty('role');
    await app.close();
  });

  it('guards routes using live membership data and rejects client role claims', async () => {
    const repository = { listActiveMemberships: vi.fn().mockResolvedValue([{ tenantId: 'tenant-a', stationIds: ['station-a'], role: 'CASHIER', permissions: ['cash.collect'] }]) };
    const app = await buildApp({ config, database: database(), tokenVerifier, memberships: repository, logger: false });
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
    const app = await buildApp({ config, database: database(ping), tokenVerifier, memberships, logger: false });
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ status: 'ok' });
    expect(ping).not.toHaveBeenCalled();
    await app.close();
  });

  it('reports readiness only after a successful Drizzle query', async () => {
    const ping = vi.fn(async () => undefined);
    const app = await buildApp({ config, database: database(ping), tokenVerifier, memberships, logger: false });
    const response = await app.inject({ method: 'GET', url: '/ready' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ready: true });
    expect(ping).toHaveBeenCalledOnce();
    await app.close();
  });

  it('returns unavailable when PostgreSQL cannot be reached', async () => {
    const app = await buildApp({ config, database: database(() => Promise.reject(new Error('offline'))), tokenVerifier, memberships, logger: false });
    const response = await app.inject({ method: 'GET', url: '/ready' });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({ ready: false });
    await app.close();
  });
});
