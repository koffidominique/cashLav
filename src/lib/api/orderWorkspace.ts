import { clearWorkspaceCache, isWorkspaceSnapshot, setCachedWorkspace } from './core.ts';
import { fetchWorkspace } from './workspace.ts';
import type { SessionContext, WorkspaceSnapshot } from '../../types/erp.ts';

export class OrderRefreshAfterCommitError extends Error {
  readonly committed = true;
  constructor() {
    super('Modification enregistrée, mais actualisation impossible. Ne répétez pas l’opération ; rechargez la page et vérifiez les tickets et les baies.');
    this.name = 'OrderRefreshAfterCommitError';
  }
}

export async function resolveOrderWorkspace(ctx: SessionContext, response: unknown): Promise<WorkspaceSnapshot> {
  const candidate = response && typeof response === 'object' ? (response as { workspace?: unknown }).workspace : undefined;
  if (isWorkspaceSnapshot(candidate)) {
    try { setCachedWorkspace(ctx.tenantId, ctx.stationId, candidate); } catch { /* storage is optional */ }
    return candidate;
  }
  try { return await fetchWorkspace(ctx); }
  catch {
    try { clearWorkspaceCache(ctx.tenantId, ctx.stationId); } catch { /* storage is optional */ }
    throw new OrderRefreshAfterCommitError();
  }
}
