import { request, setCachedWorkspace } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot } from "../../types/erp.ts";

export async function createStation(
  ctx: SessionContext,
  payload: { name: string; commune: string; code?: string },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/stations",
    ctx,
    {
      method: "POST",
      body: payload,
      requireOnline: true,
    },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}