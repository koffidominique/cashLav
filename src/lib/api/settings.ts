import { request, setCachedWorkspace } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot, VehicleCategory } from "../../types/erp.ts";

export async function updateCompanyStationSettings(
  ctx: SessionContext,
  payload: {
    tenantName?: string;
    ownerEmail?: string;
    stationName?: string;
    stationCode?: string;
    commune?: string;
    phone?: string;
    receiptFooter?: string;
    defaultOpeningFloatFCFA?: number;
    appName?: string;
    appLogo?: string;
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/settings/company",
    ctx,
    {
      method: "PATCH",
      body: payload,
      requireOnline: true,
    },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function createStationBay(
  ctx: SessionContext,
  payload: { name: string; bayType: string },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/settings/bays",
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

export async function updateStationBayConfig(
  ctx: SessionContext,
  bayId: string,
  payload: { name: string; bayType: string },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/settings/bays/${bayId}`,
    ctx,
    {
      method: "PATCH",
      body: payload,
      requireOnline: true,
    },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}

export async function updateTariffsSettings(
  ctx: SessionContext,
  payload: {
    packages: Array<{
      id: string;
      durationMinutes: number;
      commissionRatePercent: number;
      pricesFCFA: Record<VehicleCategory, number>;
    }>;
    options: Array<{ id: string; priceFCFA: number }>;
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/settings/tariffs",
    ctx,
    {
      method: "PUT",
      body: payload,
      requireOnline: true,
    },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}