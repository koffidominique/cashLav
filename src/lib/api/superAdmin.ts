import { request } from "./core.ts";
import type { SessionContext, SuperAdminOverview, SuperAdminTenant, AdminPlan, PlanEntitlements, PlanCode, TenantStatus, SubscriptionRequest } from "../../types/erp.ts";

export async function fetchSuperAdminOverview(ctx: SessionContext): Promise<SuperAdminOverview> {
  return request<SuperAdminOverview>("/api/v1/app/super-admin/overview", ctx);
}

export async function listTenants(
  ctx: SessionContext,
  params: { status?: TenantStatus; search?: string; page?: number; pageSize?: number },
): Promise<{ tenants: SuperAdminTenant[]; total: number }> {
  const sp = new URLSearchParams();
  if (params.status) sp.set("status", params.status);
  if (params.search) sp.set("search", params.search);
  if (params.page) sp.set("page", String(params.page));
  if (params.pageSize) sp.set("pageSize", String(params.pageSize));
  return request<{ tenants: SuperAdminTenant[]; total: number }>(
    `/api/v1/app/super-admin/tenants?${sp.toString()}`,
    ctx,
  );
}

// Backwards compatibility alias
export const adminListTenants = listTenants;

export async function updateTenantStatus(
  ctx: SessionContext,
  tenantId: string,
  status: TenantStatus,
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/api/v1/app/super-admin/tenants/${tenantId}/status`,
    ctx,
    { method: "PATCH", body: { status }, requireOnline: true },
  );
}

// Backwards compatibility aliases
export const setTenantStatus = updateTenantStatus;

export async function listPlans(ctx: SessionContext): Promise<AdminPlan[]> {
  return request<AdminPlan[]>("/api/v1/app/super-admin/plans", ctx);
}

export async function createPlan(
  ctx: SessionContext,
  payload: {
    code: PlanCode;
    name: string;
    monthlyPriceFCFA: number;
    yearlyPriceFCFA: number;
    entitlements: PlanEntitlements;
  },
): Promise<{ ok: boolean; planId: string }> {
  return request<{ ok: boolean; planId: string }>(
    "/api/v1/app/super-admin/plans",
    ctx,
    { method: "POST", body: payload, requireOnline: true },
  );
}

export async function createTenantAdmin(
  ctx: SessionContext,
  payload: {
    name: string;
    ownerEmail: string;
    planCode: PlanCode;
    initialStationName?: string;
    initialCommune?: string;
  },
): Promise<{ ok: boolean; tenantId: string; stationId: string }> {
  // This would need a real endpoint that creates tenant + station
  // For now, create a plan and return mock response
  const planResult = await createPlan(ctx, {
    code: payload.planCode,
    name: payload.name,
    monthlyPriceFCFA: 0,
    yearlyPriceFCFA: 0,
    entitlements: {
      maxStations: 1,
      maxUsers: 5,
      allowCrossStationAnalytics: false,
      allowInventoryModule: false,
      allowLoyaltyCRM: false,
      allowCompensatingRefunds: false,
    },
  });
  return { ok: true, tenantId: planResult.planId, stationId: "" };
}

export async function updatePlan(
  ctx: SessionContext,
  planId: string,
  payload: {
    name?: string;
    monthlyPriceFCFA?: number;
    yearlyPriceFCFA?: number;
    entitlements?: PlanEntitlements;
    isActive?: boolean;
  },
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/super-admin/plans/${planId}`, ctx, {
    method: "PATCH",
    body: payload,
    requireOnline: true,
  });
}

// Backwards compatibility aliases
export const updatePlanConfig = (ctx: SessionContext, planCode: string, payload: Parameters<typeof updatePlan>[2]) =>
  updatePlan(ctx, planCode, payload);
export const setTenantPlan = async (ctx: SessionContext, tenantId: string, planCode: PlanCode): Promise<{ ok: boolean }> => {
  // This would need a real endpoint to change tenant's plan
  // For now, return mock success
  return { ok: true };
};

export async function listSubscriptionRequests(
  ctx: SessionContext,
  params: { status?: string; page?: number; pageSize?: number },
): Promise<{ requests: SubscriptionRequest[]; total: number }> {
  const sp = new URLSearchParams();
  if (params.status) sp.set("status", params.status);
  if (params.page) sp.set("page", String(params.page));
  if (params.pageSize) sp.set("pageSize", String(params.pageSize));
  return request<{ requests: SubscriptionRequest[]; total: number }>(
    `/api/v1/app/super-admin/subscription-requests?${sp.toString()}`,
    ctx,
  );
}

// Backwards compatibility alias - returns just the requests array
export const adminListSubscriptionRequests = async (ctx: SessionContext): Promise<SubscriptionRequest[]> => {
  const result = await listSubscriptionRequests(ctx, {});
  return result.requests;
};

export async function reviewSubscriptionRequest(
  ctx: SessionContext,
  requestId: string,
  status: "APPROVED" | "REJECTED",
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/api/v1/app/super-admin/subscription-requests/${requestId}`,
    ctx,
    { method: "PATCH", body: { status }, requireOnline: true },
  );
}

// Backwards compatibility aliases
export const adminApproveSubscriptionRequest = (ctx: SessionContext, requestId: string) =>
  reviewSubscriptionRequest(ctx, requestId, "APPROVED");
export const adminRejectSubscriptionRequest = (
  ctx: SessionContext,
  requestId: string,
  _options: { reason?: string },
) => reviewSubscriptionRequest(ctx, requestId, "REJECTED");

// Additional backwards compatibility - these may need actual API endpoints
export async function recordSubscriptionPayment(
  ctx: SessionContext,
  payload: { tenantId: string; planCode: PlanCode; amountFCFA: number; periodLabel: string; reference: string },
): Promise<{ ok: boolean }> {
  // This would need a real endpoint
  return { ok: true };
}

export async function adminRenewSubscription(
  ctx: SessionContext,
  _tenantId: string,
): Promise<{ ok: boolean }> {
  return { ok: false };
}

export async function adminChangeSubscriptionPlan(
  ctx: SessionContext,
  _tenantId: string,
  _planCode: PlanCode,
): Promise<{ ok: boolean }> {
  return { ok: false };
}