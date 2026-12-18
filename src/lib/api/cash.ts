import { request, setCachedWorkspace, generateIdempotencyKey } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot, CashDenominationCount, ExpenseCategory } from "../../types/erp.ts";

export async function recordCashPayment(
  ctx: SessionContext,
  payload: { ticketId: string; cashReceivedFCFA: number },
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/cash/payments",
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

export async function recordCompensatingRefund(
  ctx: SessionContext,
  payload: { parentEntryId: string; amountFCFA: number; reason: string },
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/cash/refunds",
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

export async function openCashRegister(
  ctx: SessionContext,
  openingFloatFCFA: number,
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/cash/open",
    ctx,
    {
      method: "POST",
      body: { openingFloatFCFA },
      idempotencyKey,
      requireOnline: true,
    },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function addCashExpense(
  ctx: SessionContext,
  payload: {
    category: ExpenseCategory;
    description: string;
    amountFCFA: number;
    washerId?: string;
  },
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/cash/expenses",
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

export async function recordWasherPayouts(
  ctx: SessionContext,
  payload: {
    payouts: Array<{
      washerId: string;
      commissionSettledFCFA: number;
      tipFromDrawerFCFA: number;
      label?: string;
    }>;
    note?: string;
  },
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/cash/washer-payouts",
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

export async function closeCashRegister(
  ctx: SessionContext,
  payload: { countedCashFCFA?: number; denominations?: CashDenominationCount },
  idempotencyKey: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/cash/close",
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

export async function fetchCashClosuresHistory(
  ctx: SessionContext,
  params: {
    stationId: string | "ALL";
    dateFrom?: string;
    dateTo?: string;
    status?: "ALL" | "CLOTUREE" | "OUVERTE";
    onlyVariance?: boolean;
  },
): Promise<import("../../types/erp.ts").CashClosuresHistoryResponse> {
  const sp = new URLSearchParams();
  sp.set("stationId", params.stationId);
  if (params.dateFrom) sp.set("dateFrom", params.dateFrom);
  if (params.dateTo) sp.set("dateTo", params.dateTo);
  if (params.status) sp.set("status", params.status);
  if (params.onlyVariance) sp.set("onlyVariance", "true");
  return request<import("../../types/erp.ts").CashClosuresHistoryResponse>(
    `/api/v1/app/cash/closures-history?${sp.toString()}`,
    ctx,
  );
}

export { generateIdempotencyKey };