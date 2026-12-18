import { resolveOrderWorkspace } from './orderWorkspace.ts';
import { request, setCachedWorkspace } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot, BayStatus } from "../../types/erp.ts";

export async function updateBayStatus(
  ctx: SessionContext,
  bayId: string,
  status: BayStatus,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/bays/${bayId}`,
    ctx,
    {
      method: "PATCH",
      body: { status },
      requireOnline: true,
    },
  );
  return resolveOrderWorkspace(ctx, res);
}

export async function createWasher(
  ctx: SessionContext,
  payload: {
    fullName: string;
    phone: string;
    specialty: string;
    teamRole?: import("../../types/erp.ts").WasherTeamRole;
    rotationGroup?: import("../../types/erp.ts").WasherRotationGroup;
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/washers",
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

export async function updateWasherStatus(
  ctx: SessionContext,
  washerId: string,
  status: import("../../types/erp.ts").WasherStatus,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/washers/${washerId}/status`,
    ctx,
    { method: "PATCH", body: { status }, requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function updateWasherRole(
  ctx: SessionContext,
  washerId: string,
  payload: { teamRole?: import("../../types/erp.ts").WasherTeamRole; rotationGroup?: import("../../types/erp.ts").WasherRotationGroup },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/washers/${washerId}/role`,
    ctx,
    { method: "PATCH", body: payload, requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}