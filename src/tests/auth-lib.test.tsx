import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  clearAuth,
  completeOnboarding,
  refreshAuth,
  saveAuth,
  signUp,
  storedAuth,
  type AuthSession,
} from '../lib/auth.ts';

function makeSession(overrides: Partial<AuthSession> = {}): AuthSession {
  return {
    accessToken: 'token-1',
    refreshToken: 'refresh-1',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    email: 'user@station.ci',
    userId: 'user-1',
    tenantId: 'tenant-1',
    stationId: 'station-1',
    actorRole: 'TENANT_ADMIN',
    ...overrides,
  };
}

afterEach(() => {
  clearAuth();
  vi.restoreAllMocks();
});

describe('auth lib', () => {
  it('stocke, lit et nettoie la session ainsi que le cache workspace', () => {
    const session = makeSession();
    localStorage.setItem('washflow_workspace_cache_v2_station-1', '{"cached":true}');
    saveAuth(session);
    expect(storedAuth()).toEqual(session);

    clearAuth();
    expect(storedAuth()).toBeNull();
    expect(localStorage.getItem('washflow_workspace_cache_v2_station-1')).toBeNull();
  });

  it('rejette un mot de passe trop court et des codes PIN différents', async () => {
    await expect(signUp('a@b.ci', '1234', 'Test')).rejects.toThrow('au moins 5 caractères');
    await expect(
      completeOnboarding(
        { accessToken: 'acc', refreshToken: 'ref' },
        {
          companyName: 'Wash',
          stationName: 'Site',
          commune: 'Cocody',
          pinCode: '1234',
          pinCodeConfirm: '5678',
        },
      ),
    ).rejects.toThrow('codes PIN');
  });

  it('déduplique les appels concurrents à refreshAuth', async () => {
    saveAuth(makeSession({ refreshToken: 'ref-initial' }));
    const refreshed = makeSession({ accessToken: 'token-2', refreshToken: 'refresh-2' });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ session: refreshed }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([refreshAuth(), refreshAuth()]);
    expect(first).toEqual(refreshed);
    expect(second).toEqual(refreshed);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(storedAuth()).toEqual(refreshed);
  });
});
