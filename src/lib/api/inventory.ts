import { request, setCachedWorkspace, generateIdempotencyKey } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot } from "../../types/erp.ts";

export async function restockInventoryItem(
  ctx: SessionContext,
  itemId: string,
  payload: { quantityAdded: number; recordCashExpense: boolean },
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/inventory/${itemId}/restock`,
    ctx,
    { method: "POST", body: payload, idempotencyKey, requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function createInventoryItem(
  ctx: SessionContext,
  payload: {
    name: string;
    unit: string;
    quantity: number;
    minThreshold: number;
    unitCostFCFA: number;
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/inventory",
    ctx,
    { method: "POST", body: payload, requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function deleteInventoryItem(
  ctx: SessionContext,
  itemId: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/inventory/${encodeURIComponent(itemId)}`,
    ctx,
    { method: "DELETE", requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function consumeInventoryItem(
  ctx: SessionContext,
  itemId: string,
  payload: { quantityUsed: number; reason?: string },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/inventory/${itemId}/consume`,
    ctx,
    { method: "POST", body: payload, requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function updateInventoryThreshold(
  ctx: SessionContext,
  itemId: string,
  payload: { minThreshold: number },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/inventory/${itemId}/threshold`,
    ctx,
    { method: "PATCH", body: payload, requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export { generateIdempotencyKey };