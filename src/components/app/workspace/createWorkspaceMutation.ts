import { fetchAnalyticsOverview, isWorkspaceSnapshot, type SessionContext } from '../../../lib/api.ts';
import { OrderRefreshAfterCommitError } from '../../../lib/api/orderWorkspace.ts';
import { CashRefreshAfterCommitError } from '../../../lib/api/cashWorkspace.ts';
import type { AnalyticsOverview, WorkspaceSnapshot } from '../../../types/erp.ts';

interface Options {
  sessionCtx: SessionContext;
  scope: 'ALL' | 'station';
  period: 'today' | '7d' | '30d';
  setWorkspace: (value: WorkspaceSnapshot | null) => void;
  setWorkspaceLoadError: (value: string) => void;
  setAnalytics: (value: AnalyticsOverview | null) => void;
  setErrorMsg: (value: string) => void;
}

export function createWorkspaceMutation({ sessionCtx, scope, period, setWorkspace, setWorkspaceLoadError, setAnalytics, setErrorMsg }: Options) {
  return async (fn: () => Promise<WorkspaceSnapshot>) => {
    try {
      setErrorMsg('');
      const updated = await fn();
      if (!isWorkspaceSnapshot(updated)) {
        throw new Error('Le serveur a renvoyé un espace incomplet. Rechargez les données avant de continuer.');
      }
      setWorkspace(updated);
      try {
        const an = await fetchAnalyticsOverview(
          sessionCtx,
          scope === 'ALL' ? 'ALL' : updated.activeStationId,
          period
        );
        setAnalytics(an);
      } catch {
        // Une erreur analytics ne doit pas transformer une écriture réussie en échec.
        setAnalytics(null);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erreur opérationnelle';
      setErrorMsg(msg);
      if (err instanceof CashRefreshAfterCommitError || err instanceof OrderRefreshAfterCommitError) {
        setWorkspace(null);
        setAnalytics(null);
        setWorkspaceLoadError(msg);
      }
      throw err;
    }
  };
}
