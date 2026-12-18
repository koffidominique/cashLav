import { clearWorkspaceCache, isWorkspaceSnapshot, setCachedWorkspace } from './core.ts';
import { fetchWorkspace } from './workspace.ts';
import type { SessionContext, WorkspaceSnapshot } from '../../types/erp.ts';

/** A successful financial write must not be retried as if it failed to commit. */
export class CashRefreshAfterCommitError extends Error {
  readonly committed = true;
  constructor() {
    super('Opération de caisse enregistrée, mais actualisation impossible. Ne répétez pas l’opération ; rechargez la page ou vérifiez le journal de caisse.');
    this.name = 'CashRefreshAfterCommitError';
  }
}

export async function resolveCashWorkspace(ctx: SessionContext, response: unknown): Promise<WorkspaceSnapshot> {
  const candidate = response && typeof response === 'object' ? (response as { workspace?: unknown }).workspace : undefined;
  if (isWorkspaceSnapshot(candidate)) {
    try { setCachedWorkspace(ctx.tenantId, ctx.stationId, candidate); } catch { /* storage is optional */ }
    return candidate;
  }
  try {
    return await fetchWorkspace(ctx);
  } catch {
    try { clearWorkspaceCache(ctx.tenantId, ctx.stationId); } catch { /* storage is optional */ }
    throw new CashRefreshAfterCommitError();
  }
}
