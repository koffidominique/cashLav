import { afterEach, describe, expect, it, vi } from 'vitest';
import { createWorkspaceMutation } from '../components/app/workspace/createWorkspaceMutation.ts';
import { fetchAnalyticsOverview, isWorkspaceSnapshot } from '../lib/api.ts';
import { CashRefreshAfterCommitError } from '../lib/api/cashWorkspace.ts';
import type { SessionContext } from '../lib/api.ts';
import type { AnalyticsOverview, WorkspaceSnapshot } from '../types/erp.ts';

vi.mock('../lib/api.ts', () => ({ fetchAnalyticsOverview: vi.fn(), isWorkspaceSnapshot: vi.fn() }));
afterEach(() => vi.resetAllMocks());
const ctx: SessionContext = { tenantId: 't', stationId: 'old', actorRole: 'CASHIER', actorEmail: '' };
const ws = { activeStationId: 'new' } as WorkspaceSnapshot;

function setup(scope: 'ALL' | 'station') {
  const options = { sessionCtx: ctx, scope, period: '7d' as const, setWorkspace: vi.fn(), setWorkspaceLoadError: vi.fn(), setAnalytics: vi.fn(), setErrorMsg: vi.fn() };
  return { ...options, run: createWorkspaceMutation(options) };
}

describe('mutation workspace', () => {
  it.each([['ALL', 'ALL'], ['station', 'new']] as const)('actualise les analytics pour le périmètre %s', async (scope, target) => {
    vi.mocked(isWorkspaceSnapshot).mockReturnValue(true);
    const analytics = {} as AnalyticsOverview;
    vi.mocked(fetchAnalyticsOverview).mockResolvedValue(analytics);
    const p = setup(scope);
    await p.run(async () => ws);
    expect(p.setWorkspace).toHaveBeenCalledWith(ws);
    expect(fetchAnalyticsOverview).toHaveBeenCalledWith(ctx, target, '7d');
    expect(p.setAnalytics).toHaveBeenCalledWith(analytics);
    expect(p.setErrorMsg).toHaveBeenCalledWith('');
  });

  it('retransmet la même erreur de mutation après affichage', async () => {
    const p = setup('station');
    const err = new Error('Caisse refusée');
    await expect(p.run(async () => { throw err; })).rejects.toBe(err);
    expect(p.setErrorMsg).toHaveBeenCalledWith('Caisse refusée');
    expect(p.setWorkspace).not.toHaveBeenCalled();
    expect(fetchAnalyticsOverview).not.toHaveBeenCalled();
  });

  it('masque les données périmées après une écriture de caisse confirmée', async () => {
    const p = setup('station');
    const err = new CashRefreshAfterCommitError();
    await expect(p.run(async () => { throw err; })).rejects.toBe(err);
    expect(p.setWorkspace).toHaveBeenCalledWith(null);
    expect(p.setWorkspaceLoadError).toHaveBeenCalledWith(expect.stringContaining('enregistrée'));
  });

  it('utilise un message générique tout en retransmettant les erreurs non Error', async () => {
    const p = setup('station');
    await expect(p.run(async () => { throw 'refus'; })).rejects.toBe('refus');
    expect(p.setErrorMsg).toHaveBeenCalledWith('Erreur opérationnelle');
  });
});
