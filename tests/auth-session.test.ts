import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import {
  authConfig,
  completeOnboarding,
  hasPendingAuthCallback,
  login,
  saveAuth,
  storedAuth,
  restoreAuth,
  type AuthSession,
} from '../src/lib/auth.ts';

class MemoryStorage {
  private values = new Map<string, string>();
  getItem(key: string): string | null { return this.values.get(key) ?? null; }
  setItem(key: string, value: string): void { this.values.set(key, value); }
  removeItem(key: string): void { this.values.delete(key); }
  clear(): void { this.values.clear(); }
  key(index: number): string | null { return [...this.values.keys()][index] ?? null; }
  get length(): number { return this.values.size; }
}

const validSession: AuthSession = {
  accessToken: 'signed-access-token',
  refreshToken: 'rotating-refresh-token',
  expiresAt: Math.floor(Date.now() / 1000) + 3600,
  email: 'owner@example.ci',
  tenantId: 'tenant-uuid',
  stationId: 'station-uuid',
  actorRole: 'TENANT_ADMIN',
};

const originalFetch = globalThis.fetch;
const originalWindow = globalThis.window;

beforeEach(() => {
  globalThis.sessionStorage = new MemoryStorage() as unknown as Storage;
  globalThis.localStorage = new MemoryStorage() as unknown as Storage;
});

afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalWindow) {
    Object.defineProperty(globalThis, 'window', { configurable: true, value: originalWindow });
  } else {
    Reflect.deleteProperty(globalThis, 'window');
  }
});

test('Supabase callback tokens are detected before a stored session is restored', () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { hash: '#access_token=callback-access&refresh_token=callback-refresh&type=signup', search: '' } },
  });
  assert.equal(hasPendingAuthCallback(), true);
});

test('email callback type is detected before an older session can be restored', () => {
  Object.defineProperty(globalThis, 'window', {
    configurable: true,
    value: { location: { hash: '#type=recovery', search: '' } },
  });
  assert.equal(hasPendingAuthCallback(), true);
});

test('an explicit unconfigured Supabase response stays distinct from an API outage', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({
    mode: 'supabase',
    configured: false,
    emailActionsReady: false,
    signupReady: false,
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  assert.deepEqual(await authConfig(), {
    mode: 'supabase',
    configured: false,
    emailActionsReady: false,
    signupReady: false,
  });
});

test('non-JSON auth responses identify a broken API proxy instead of missing Supabase config', async () => {
  globalThis.fetch = async () => new Response('<html>SPA fallback</html>', {
    status: 502,
    headers: { 'Content-Type': 'text/html' },
  });

  await assert.rejects(authConfig(), /route Auth ne renvoie pas de JSON/);
});

test('login consumes the session envelope returned by the Go API', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ session: validSession }), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });

  const result = await login(validSession.email, 'not-stored');
  assert.deepEqual(result, validSession);
  assert.deepEqual(storedAuth(), validSession);
});

test('session restoration maps verified role claims and preserves the stored tokens', async () => {
  saveAuth(validSession);
  globalThis.fetch = async () => new Response(JSON.stringify({
    session: {
      subject: 'user-uuid',
      email: 'verified@example.ci',
      role: 'OWNER',
      tenantId: 'verified-tenant',
      stationId: 'verified-station',
      expiresAt: validSession.expiresAt,
    },
  }), { status: 200, headers: { 'Content-Type': 'application/json' } });

  const result = await restoreAuth();
  assert.equal(result?.actorRole, 'OWNER');
  assert.equal(result?.tenantId, 'verified-tenant');
  assert.equal(result?.email, 'verified@example.ci');
  assert.equal(result?.accessToken, validSession.accessToken);
  assert.equal(result?.refreshToken, validSession.refreshToken);
});

test('onboarding stores the session returned after the membership claims are refreshed', async () => {
  let requestBody: Record<string, unknown> | undefined;
  globalThis.fetch = async (_input, init) => {
    requestBody = JSON.parse(String(init?.body)) as Record<string, unknown>;
    return new Response(JSON.stringify({ ok: true, tenantId: 'tenant-uuid', stationId: 'station-uuid', session: validSession }), {
      status: 201,
      headers: { 'Content-Type': 'application/json' },
    });
  };

  const result = await completeOnboarding(
    { accessToken: 'pending-access', refreshToken: 'pending-refresh' },
    {
      companyName: 'Entreprise CI',
      stationName: 'Cocody',
      commune: 'Cocody',
      stationAddress: 'Rue des Jardins',
      stationPhone: '+225 07 00 00 00 00',
      fullName: 'Awa Koné',
    },
  );
  assert.equal(requestBody?.accessToken, 'pending-access');
  assert.equal(requestBody?.refreshToken, 'pending-refresh');
  assert.equal(requestBody?.stationAddress, 'Rue des Jardins');
  assert.equal(requestBody?.stationPhone, '+225 07 00 00 00 00');
  assert.equal(result.actorRole, 'TENANT_ADMIN');
  assert.deepEqual(storedAuth(), validSession);
});
