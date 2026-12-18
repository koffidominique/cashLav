import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAuthStore } from '../stores/useAuthStore.ts';
import { bootstrapAuth } from '../stores/authBootstrap.ts';
import { clearAuth } from '../lib/auth.ts';
import { fetchAnalyticsOverview, fetchWorkspace, getCachedWorkspace } from '../lib/api.ts';
import type { WorkspaceSnapshot } from '../types/erp.ts';

vi.mock('../stores/authBootstrap.ts', () => ({ bootstrapAuth: vi.fn() }));
vi.mock('../lib/auth.ts', () => ({ clearAuth: vi.fn() }));
vi.mock('../lib/api.ts', () => ({ fetchWorkspace: vi.fn(), fetchAnalyticsOverview: vi.fn(), getCachedWorkspace: vi.fn() }));
vi.mock('../hooks/useStockAlerts.ts', () => ({ useStockAlerts: vi.fn(() => ({})) }));

const session = { accessToken: 'token', refreshToken: 'refresh', expiresAt: 9e12, email: 'a@example.test', userId: 'user1', tenantId: 'tenant', stationId: 'station', actorRole: 'CASHIER' as const };
const ws = { activeStationId: 'station' } as WorkspaceSnapshot;

beforeEach(() => {
  vi.mocked(bootstrapAuth).mockResolvedValue({ config: { configured: true, emailActionsReady: true, signupReady: true }, session });
  vi.mocked(getCachedWorkspace).mockReturnValue(null);
  vi.mocked(fetchWorkspace).mockResolvedValue(ws);
  vi.mocked(fetchAnalyticsOverview).mockRejectedValue(new Error('Analytics indisponible'));
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('useAuthStore intégré au workspace', () => {
  it('restaure la session puis charge le workspace même sans analytics', async () => {
    const { result } = renderHook(() => useAuthStore());
    await waitFor(() => expect(result.current.workspace).toEqual(ws));
    expect(result.current.authSession).toEqual(session);
    expect(result.current.sessionCtx.stationId).toBe('station');
    expect(result.current.analytics).toBeNull();
    expect(result.current.workspaceLoadError).toBe('');
    expect(result.current.workspaceLoading).toBe(false);
  });

  it('efface session, workspace et analytics lors de l’expiration', async () => {
    const { result } = renderHook(() => useAuthStore());
    await waitFor(() => expect(result.current.workspace).toEqual(ws));
    act(() => { window.dispatchEvent(new Event('ivoirewash-auth-expired')); });
    expect(clearAuth).toHaveBeenCalledOnce();
    expect(result.current.authSession).toBeNull();
    expect(result.current.workspace).toBeNull();
    expect(result.current.analytics).toBeNull();
  });

  it('signale l’échec du workspace sans inventer de données', async () => {
    vi.mocked(fetchWorkspace).mockRejectedValue(new Error('offline'));
    const { result } = renderHook(() => useAuthStore());
    await waitFor(() => expect(result.current.workspaceLoadError).toBe('Connexion aux données impossible'));
    expect(result.current.workspace).toBeNull();
    expect(result.current.workspaceLoading).toBe(false);
  });

  it('ignore une ancienne réponse lors d’un changement de station', async () => {
    let resolveOld!: (value: WorkspaceSnapshot) => void;
    vi.mocked(fetchWorkspace).mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
      .mockResolvedValue({ activeStationId: 'station-2' } as WorkspaceSnapshot);
    const { result } = renderHook(() => useAuthStore());
    await waitFor(() => expect(fetchWorkspace).toHaveBeenCalledTimes(1));
    act(() => result.current.setSessionCtx(current => ({ ...current, stationId: 'station-2' })));
    await waitFor(() => expect(result.current.workspace?.activeStationId).toBe('station-2'));
    await act(async () => { resolveOld(ws); });
    expect(result.current.workspace?.activeStationId).toBe('station-2');
  });

});
