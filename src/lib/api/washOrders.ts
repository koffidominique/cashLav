import { request, setCachedWorkspace } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot, WashOrderStatus } from "../../types/erp.ts";

export async function createWashOrder(
  ctx: SessionContext,
  payload: {
    vehiclePlate: string;
    vehicleModel: string;
    vehicleCategory: import("../../types/erp.ts").VehicleCategory;
    clientName: string;
    clientPhone: string;
    servicePackageId: string;
    extraOptionIds: string[];
    bayId?: string;
    washerId?: string;
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/wash-orders",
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

export async function updateWashOrderStatus(
  ctx: SessionContext,
  orderId: string,
  status: WashOrderStatus,
  washerId?: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/wash-orders/${orderId}/status`,
    ctx,
    {
      method: "PATCH",
      body: { status, washerId },
      requireOnline: true,
    },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function listWashOrders(
  ctx: SessionContext,
  params: { status?: WashOrderStatus; dateFrom?: string; dateTo?: string },
): Promise<import("../../types/erp.ts").WashOrder[]> {
  const sp = new URLSearchParams();
  if (params.status) sp.set("status", params.status);
  if (params.dateFrom) sp.set("dateFrom", params.dateFrom);
  if (params.dateTo) sp.set("dateTo", params.dateTo);
  return request<import("../../types/erp.ts").WashOrder[]>(
    `/api/v1/app/wash-orders?${sp.toString()}`,
    ctx,
  );
}