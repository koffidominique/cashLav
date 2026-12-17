import { useCallback, useEffect, useRef, useState } from 'react';
import { fetchWorkspace, type SessionContext } from '../lib/api.ts';
import { useStockAlerts } from '../hooks/useStockAlerts.ts';
import type { AnalyticsOverview, WorkspaceSnapshot } from '../types/erp.ts';

/** Owns the workspace state; network failures are never represented as success. */
export function useDataStore() {
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [workspaceLoading, setWorkspaceLoading] = useState(true);
  const [workspaceLoadError, setWorkspaceLoadError] = useState('');
  const [analytics, setAnalytics] = useState<AnalyticsOverview | null>(null);
  const stockAlerts = useStockAlerts(workspace);
  const generation = useRef(0);

  useEffect(() => () => { generation.current += 1; }, []);

  const runMutation = useCallback(async <T>(fn: () => Promise<T>) => {
    try {
      const data = await fn();
      return { success: true as const, data };
    } catch (err) {
      return { success: false as const, error: err instanceof Error ? err.message : 'Erreur inconnue' };
    }
  }, []);

  const refreshWorkspace = useCallback(async (ctx: SessionContext) => {
    const request = ++generation.current;
    setWorkspaceLoading(true);
    setWorkspaceLoadError('');
    try {
      const result = await fetchWorkspace(ctx);
      if (request === generation.current) setWorkspace(result);
      return { success: true as const, workspace: result };
    } catch (err) {
      const error = err instanceof Error ? err.message : 'Erreur de chargement';
      if (request === generation.current) setWorkspaceLoadError(error);
      return { success: false as const, error };
    } finally {
      if (request === generation.current) setWorkspaceLoading(false);
    }
  }, []);

  return {
    workspace, setWorkspace, workspaceLoading, setWorkspaceLoading,
    workspaceLoadError, setWorkspaceLoadError, analytics, setAnalytics,
    stockAlerts, runMutation, refreshWorkspace,
  };
}
