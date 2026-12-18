import { request, setCachedWorkspace, generateIdempotencyKey } from "./core.ts";
import { fetchWorkspace } from "./workspace.ts";
import type { SessionContext, WorkspaceSnapshot, VehicleCategory } from "../../types/erp.ts";

export async function createWashTicket(
  ctx: SessionContext,
  payload: {
    vehiclePlate?: string;
    vehicleCategory: VehicleCategory;
    servicePackageId: string;
    clientName?: string;
    clientPhone?: string;
    washBayId?: string;
  },
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/tickets",
    ctx,
    {
      method: "POST",
      body: {
        tenantId: ctx.tenantId,
        stationId: ctx.stationId,
        vehiclePlate: payload.vehiclePlate,
        vehicleCategory: payload.vehicleCategory,
        servicePackageId: payload.servicePackageId,
        clientName: payload.clientName,
        clientPhone: payload.clientPhone,
        washBayId: payload.washBayId,
      },
      idempotencyKey,
      requireOnline: true,
    },
  );
  const snapshot = await fetchWorkspace(ctx);
  return snapshot;
}

export async function createOrder(
  ctx: SessionContext,
  payload: {
    licensePlate: string;
    vehicleModel: string;
    category: VehicleCategory;
    clientName: string;
    clientPhone: string;
    packageId: string;
    extraOptionIds: string[];
    bayId?: string;
    washerId?: string;
  },
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/orders",
    ctx,
    {
      method: "POST",
      body: payload,
      idempotencyKey,
      requireOnline: true,
    },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function updateOrderStatus(
  ctx: SessionContext,
  ticketId: string,
  payload: {
    status: import("../../types/erp.ts").TicketStatus;
    bayId?: string;
    washerId?: string;
    cancelReason?: string;
  },
): Promise<{ workspace: WorkspaceSnapshot; smsLog?: import("../../types/erp.ts").SmsMessageLog | null }> {
  const res = await request<{
    workspace: WorkspaceSnapshot;
    smsLog?: import("../../types/erp.ts").SmsMessageLog | null;
  }>(`/api/v1/app/orders/${ticketId}/status`, ctx, {
    method: "PATCH",
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res;
}

export { generateIdempotencyKey };