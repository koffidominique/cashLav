import { beforeEach, expect, it, vi } from 'vitest';
import { OrderRefreshAfterCommitError, resolveOrderWorkspace } from '../lib/api/orderWorkspace.ts';
import { clearWorkspaceCache, isWorkspaceSnapshot, setCachedWorkspace } from '../lib/api/core.ts';
import { fetchWorkspace } from '../lib/api/workspace.ts';
import { createWorkspaceMutation } from '../components/app/workspace/createWorkspaceMutation.ts';
import type { SessionContext, WorkspaceSnapshot } from '../types/erp.ts';

vi.mock('../lib/api/core.ts', () => ({ clearWorkspaceCache: vi.fn(), isWorkspaceSnapshot: vi.fn(), setCachedWorkspace: vi.fn() }));
vi.mock('../lib/api/workspace.ts', () => ({ fetchWorkspace: vi.fn() }));
vi.mock('../lib/api.ts', () => ({ fetchAnalyticsOverview: vi.fn(), isWorkspaceSnapshot: vi.fn() }));
const ctx: SessionContext = { tenantId: 'tenant', stationId: 'station', actorRole: 'CASHIER', actorEmail: 'a' };
const workspace = { activeStationId: 'station' } as WorkspaceSnapshot;
beforeEach(() => vi.resetAllMocks());

it('utilise le workspace retourné ou recharge après une commande validée', async () => {
  vi.mocked(isWorkspaceSnapshot).mockReturnValueOnce(true).mockReturnValueOnce(false);
  expect(await resolveOrderWorkspace(ctx, { workspace })).toBe(workspace);
  expect(setCachedWorkspace).toHaveBeenCalledWith('tenant', 'station', workspace);
  vi.mocked(fetchWorkspace).mockResolvedValueOnce(workspace);
  expect(await resolveOrderWorkspace(ctx, { workspaceRefreshRequired: true })).toBe(workspace);
});

it('masque le workspace périmé et avertit si le rechargement échoue après commit', async () => {
  vi.mocked(fetchWorkspace).mockRejectedValueOnce(new Error('network'));
  const setWorkspace = vi.fn(), setWorkspaceLoadError = vi.fn(), setAnalytics = vi.fn(), setErrorMsg = vi.fn();
  const mutate = createWorkspaceMutation({ sessionCtx: ctx, scope: 'station', period: 'today', setWorkspace, setWorkspaceLoadError, setAnalytics, setErrorMsg });
  await expect(mutate(() => resolveOrderWorkspace(ctx, { ticketId: 'ticket' }))).rejects.toBeInstanceOf(OrderRefreshAfterCommitError);
  expect(clearWorkspaceCache).toHaveBeenCalledWith('tenant', 'station');
  expect(setWorkspace).toHaveBeenCalledWith(null);
  expect(setAnalytics).toHaveBeenCalledWith(null);
  expect(setWorkspaceLoadError).toHaveBeenCalledWith(expect.stringContaining('Ne répétez pas'));
});
