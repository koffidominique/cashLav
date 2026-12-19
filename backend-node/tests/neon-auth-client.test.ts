import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NeonAuthClient } from '../src/modules/auth/neon-auth-client.js';

const baseUrl = 'https://auth.example.invalid/neondb/auth';
const config = {
  NEON_AUTH_BASE_URL: baseUrl,
  NEON_AUTH_JWKS_URL: `${baseUrl}/.well-known/jwks.json`,
  FRONTEND_URL: 'https://app.example.invalid',
};

const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');
const makeJwt = (payload: Record<string, unknown>) => {
  const header = encode({ alg: 'RS256', typ: 'JWT' });
  const body = encode(payload);
  return `${header}.${body}.signature`;
};

const jsonResponse = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
    ...init,
  });

function installFetch(handler: (url: string, init: RequestInit) => Response | Promise<Response>) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    return handler(url, init ?? {});
  });
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

const client = () => new NeonAuthClient(config);

describe('NeonAuthClient Better Auth REST', () => {
  beforeEach(() => {
    vi.useRealTimers();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('health probes /ok and reports the provider as configured', async () => {
    const fetchMock = installFetch((url) => {
      expect(url).toBe(`${baseUrl}/ok`);
      return jsonResponse({ ok: true });
    });

    await expect(client().health()).resolves.toEqual({
      configured: true,
      emailActionsReady: true,
      signupReady: true,
    });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('health falls back to the JWKS endpoint when /ok is unavailable', async () => {
    installFetch((url) => {
      if (url === `${baseUrl}/ok`) return new Response('nope', { status: 404 });
      return jsonResponse({ keys: [] });
    });

    await expect(client().health()).resolves.toEqual({
      configured: true,
      emailActionsReady: true,
      signupReady: true,
    });
  });

  it('login exchanges the session cookie for a JWT through /get-session', async () => {
    const jwt = makeJwt({
      sub: 'user-1',
      email: 'user@example.invalid',
      exp: Math.floor(Date.now() / 1000) + 900,
    });
    const fetchMock = installFetch((url, init) => {
      if (url === `${baseUrl}/sign-in/email`) {
        expect(init.method).toBe('POST');
        expect(JSON.parse(String(init.body))).toEqual({
          email: 'user@example.invalid',
          password: 'secret123',
          rememberMe: true,
        });
        return new Response(JSON.stringify({ user: { id: 'user-1' } }), {
          status: 200,
          headers: {
            'Content-Type': 'application/json',
            'set-cookie': '__Secure-neon-auth.session_token=session%2Bvalue%3D; Path=/; HttpOnly; Secure',
          },
        });
      }
      if (url === `${baseUrl}/get-session`) {
        expect(new Headers(init.headers).get('Cookie')).toBe('__Secure-neon-auth.session_token=session%2Bvalue%3D');
        expect(new Headers(init.headers).get('Origin')).toBe('https://app.example.invalid');
        return new Response(JSON.stringify({
          session: { id: 'session-1', token: 'session%2Bvalue%3D', expiresAt: new Date().toISOString(), userId: 'user-1' },
          user: { id: 'user-1', email: 'user@example.invalid', name: 'User One' },
        }), {
          status: 200,
          headers: { 'Content-Type': 'application/json', 'set-auth-jwt': jwt },
        });
      }
      return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
    });

    const tokens = await client().login('user@example.invalid', 'secret123');
    expect(tokens.access_token).toBe(jwt);
    expect(tokens.refresh_token).toBe('session%2Bvalue%3D');
    expect(tokens.email).toBe('user@example.invalid');
    expect(tokens.expires_in).toBeGreaterThan(800);
    expect(tokens.expires_in).toBeLessThanOrEqual(900);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('signup reports pending confirmation when the provider returns no session', async () => {
    installFetch((url) => {
      expect(url).toBe(`${baseUrl}/sign-up/email`);
      return jsonResponse({ user: { id: 'user-2', email: 'new@example.invalid', name: 'New User' } });
    });

    await expect(client().signup('new@example.invalid', 'secret123', 'New User')).resolves.toEqual({
      pendingEmailConfirmation: true,
    });
  });

  it('resetPassword posts the recovery token and new password', async () => {
    const fetchMock = installFetch((url, init) => {
      expect(url).toBe(`${baseUrl}/reset-password`);
      expect(init.method).toBe('POST');
      expect(JSON.parse(String(init.body))).toEqual({ newPassword: 'new-secret123', token: 'reset-token' });
      return jsonResponse({});
    });

    await expect(client().resetPassword('reset-token', 'new-secret123')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it('recover asks for a reset link with the frontend redirect', async () => {
    installFetch((url, init) => {
      expect(url).toBe(`${baseUrl}/forget-password`);
      expect(JSON.parse(String(init.body))).toEqual({
        email: 'user@example.invalid',
        redirectTo: 'https://app.example.invalid/auth/reset',
      });
      return jsonResponse({ message: 'Check your email' });
    });

    await expect(client().recover('user@example.invalid')).resolves.toEqual({
      message: 'Check your email',
    });
  });

  it('logout calls /sign-out with the session cookie and ignores failures', async () => {
    const fetchMock = installFetch((url, init) => {
      expect(url).toBe(`${baseUrl}/sign-out`);
      expect(new Headers(init.headers).get('Cookie')).toBe('__Secure-neon-auth.session_token=session%2Bvalue%3D');
      return new Response(JSON.stringify({}), { status: 200, headers: { 'Content-Type': 'application/json' } });
    });

    await expect(client().logout('session%2Bvalue%3D')).resolves.toBeUndefined();
    expect(fetchMock).toHaveBeenCalledOnce();

    installFetch(() => new Response('boom', { status: 500 }));
    await expect(client().logout('session%2Bvalue%3D')).resolves.toBeUndefined();
  });
});