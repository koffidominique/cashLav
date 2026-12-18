import { request, setCachedWorkspace, isWorkspaceSnapshot, cacheKey, ApiError } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot } from "../../types/erp.ts";

export async function fetchWorkspace(
  ctx: SessionContext,
): Promise<WorkspaceSnapshot> {
  const qs = ctx.stationId
    ? `?stationId=${encodeURIComponent(ctx.stationId)}`
    : "";
  const response = await request<unknown>(`/api/v1/app/workspace${qs}`, ctx);
  const snapshot = isWorkspaceSnapshot(response)
    ? response
    : typeof response === "object" && response !== null && !Array.isArray(response) && isWorkspaceSnapshot((response as Record<string, unknown>).workspace)
      ? (response as Record<string, unknown>).workspace as WorkspaceSnapshot
      : null;
  if (!snapshot) {
    throw new ApiError("Réponse invalide du serveur : espace incomplet.", 502);
  }
  setCachedWorkspace(ctx.tenantId, ctx.stationId, snapshot);
  return snapshot;
}