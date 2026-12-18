import type { Container } from '../container.js';
import type { ScopedRequest } from './cash-support.js';

/** A committed ticket mutation remains successful if the subsequent read fails. */
export async function withOrderWorkspace<T extends object>(container: Container, request: ScopedRequest, result: T) {
  if (request.membership?.permissions.includes('workspace.view') && container.workspaceService) {
    try {
      const workspace = await container.workspaceService.getWorkspace(request.tenantId, request.stationId, request.membership.stationIds, request.membership.permissions);
      return { ...result, workspace };
    } catch (error) {
      request.log.warn({ errorName: error instanceof Error ? error.name : 'UnknownError' }, 'Ticket committed; workspace refresh unavailable');
    }
  }
  return { ...result, workspaceRefreshRequired: true };
}
