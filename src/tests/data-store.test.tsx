import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useDataStore } from '../stores/useDataStore.ts';
import { fetchWorkspace } from '../lib/api.ts';
import { useStockAlerts } from '../hooks/useStockAlerts.ts';
import type { SessionContext } from '../lib/api.ts';
import type { WorkspaceSnapshot } from '../types/erp.ts';

vi.mock('../lib/api.ts', () => ({ fetchWorkspace: vi.fn() }));
vi.mock('../hooks/useStockAlerts.ts', () => ({ useStockAlerts: vi.fn(() => ({})) }));

afterEach(() => vi.resetAllMocks());
const context: SessionContext = { tenantId: 't1', stationId: 's1', actorRole: 'CASHIER', actorEmail: 'a@example.test' };
const snapshot = (id: string) => ({ activeStationId: id } as WorkspaceSnapshot);

describe('useDataStore', () => {
  it('charge le workspace réel et en dérive les alertes', async () => {
    const workspace = snapshot('s1');
    vi.mocked(fetchWorkspace).mockResolvedValue(workspace);
    const { result } = renderHook(() => useDataStore());
    await act(async () => {
      expect(await result.current.refreshWorkspace(context)).toEqual({ success: true, workspace });
    });
    expect(fetchWorkspace).toHaveBeenCalledWith(context);
    expect(result.current.workspace).toEqual(workspace);
    expect(useStockAlerts).toHaveBeenLastCalledWith(workspace);
    expect(result.current.workspaceLoading).toBe(false);
  });

  it('remonte les erreurs sans annoncer de chargement réussi', async () => {
    vi.mocked(fetchWorkspace).mockRejectedValue(new Error('API indisponible'));
    const { result } = renderHook(() => useDataStore());
    await act(async () => {
      expect(await result.current.refreshWorkspace(context)).toEqual({ success: false, error: 'API indisponible' });
    });
    expect(result.current.workspace).toBeNull();
    expect(result.current.workspaceLoadError).toBe('API indisponible');
    expect(result.current.workspaceLoading).toBe(false);
    expect(await result.current.runMutation(async () => { throw new Error('Refus'); })).toEqual({ success: false, error: 'Refus' });
  });

  it('ne remplace pas le dernier workspace par une réponse plus ancienne', async () => {
    let resolveFirst!: (workspace: WorkspaceSnapshot) => void;
    vi.mocked(fetchWorkspace).mockImplementationOnce(() => new Promise(resolve => { resolveFirst = resolve; }))
      .mockResolvedValueOnce(snapshot('s2'));
    const { result } = renderHook(() => useDataStore());
    let first!: Promise<unknown>;
    await act(async () => {
      first = result.current.refreshWorkspace(context);
      await result.current.refreshWorkspace({ ...context, stationId: 's2' });
    });
    await act(async () => { resolveFirst(snapshot('s1')); await first; });
    expect(result.current.workspace?.activeStationId).toBe('s2');
    expect(result.current.workspaceLoading).toBe(false);
  });
});
