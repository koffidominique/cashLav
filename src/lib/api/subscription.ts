import { request, setCachedWorkspace } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot, SubscriptionInfo, PlanCode, SubscriptionRequest } from "../../types/erp.ts";

export async function getSubscriptionInfo(ctx: SessionContext): Promise<SubscriptionInfo> {
  return request<SubscriptionInfo>("/api/v1/app/subscription", ctx);
}

// Backwards compatibility alias
export const getSubscription = getSubscriptionInfo;

export async function requestSubscriptionChange(
  ctx: SessionContext,
  payload: { planCode: PlanCode; billingCycle?: "monthly" | "yearly" },
): Promise<SubscriptionRequest> {
  const res = await request<{ subscriptionRequest: SubscriptionRequest }>(
    "/api/v1/app/subscription/request-change",
    ctx,
    { method: "POST", body: payload, requireOnline: true },
  );
  return res.subscriptionRequest;
}

// Backwards compatibility aliases
export const createSubscriptionRequest = requestSubscriptionChange;
export const createSubscriptionRenewalRequest = requestSubscriptionChange;
export const createSubscriptionUpgradeRequest = requestSubscriptionChange;

export async function cancelSubscriptionRequest(
  ctx: SessionContext,
  requestId: string,
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/subscription/requests/${requestId}`,
    ctx,
    { method: "DELETE", requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}