import type { Container } from '../container.js';
import type { ScopedRequest } from './cash-support.js';

/** The financial write is already committed. Never turn a failed refresh into a failed write. */
export async function withCashWorkspace<T extends object>(container: Container, request: ScopedRequest, result: T) {
  const member = request.membership;
  if (!member || !member.stationIds.includes(request.stationId) || !member.permissions.includes('workspace.view') || !container.workspaceService) {
    return { ...result, workspaceRefreshRequired: true };
  }
  try {
    const workspace = await container.workspaceService.getWorkspace(request.tenantId, request.stationId, member.stationIds, member.permissions);
    return { ...result, workspace };
  } catch (error) {
    request.log.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Cash committed; workspace refresh unavailable');
    return { ...result, workspaceRefreshRequired: true };
  }
}
