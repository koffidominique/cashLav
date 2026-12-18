import { beforeEach, expect, it, vi } from 'vitest';
import { CashRefreshAfterCommitError, resolveCashWorkspace } from '../lib/api/cashWorkspace.ts';
import { clearWorkspaceCache, isWorkspaceSnapshot, setCachedWorkspace } from '../lib/api/core.ts';
import { fetchWorkspace } from '../lib/api/workspace.ts';
import type { SessionContext, WorkspaceSnapshot } from '../types/erp.ts';

vi.mock('../lib/api/core.ts', () => ({ clearWorkspaceCache: vi.fn(), isWorkspaceSnapshot: vi.fn(), setCachedWorkspace: vi.fn() }));
vi.mock('../lib/api/workspace.ts', () => ({ fetchWorkspace: vi.fn() }));
const ctx: SessionContext = { tenantId: 't', stationId: 's', actorRole: 'CASHIER', actorEmail: 'a' };
const workspace = { activeStationId: 's' } as WorkspaceSnapshot;
beforeEach(() => vi.resetAllMocks());

it('utilise le workspace retourné après une opération de caisse', async () => {
  vi.mocked(isWorkspaceSnapshot).mockReturnValue(true);
  expect(await resolveCashWorkspace(ctx, { workspace })).toBe(workspace);
  expect(setCachedWorkspace).toHaveBeenCalledWith('t', 's', workspace);
  expect(fetchWorkspace).not.toHaveBeenCalled();
});
it('recharge si nécessaire et indique clairement une écriture confirmée si la lecture échoue', async () => {
  vi.mocked(isWorkspaceSnapshot).mockReturnValue(false);
  vi.mocked(fetchWorkspace).mockResolvedValueOnce(workspace).mockRejectedValueOnce(new Error('network'));
  expect(await resolveCashWorkspace(ctx, { sessionId: 'id' })).toBe(workspace);
  await expect(resolveCashWorkspace(ctx, { sessionId: 'id' })).rejects.toBeInstanceOf(CashRefreshAfterCommitError);
  expect(clearWorkspaceCache).toHaveBeenCalledWith('t', 's');
});
