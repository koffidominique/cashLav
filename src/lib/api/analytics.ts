import { request } from "./core.ts";
import type { SessionContext, AnalyticsOverview } from "../../types/erp.ts";

export async function fetchAnalyticsOverview(
  ctx: SessionContext,
  stationScope: string | "ALL",
  period: "today" | "7d" | "30d",
): Promise<AnalyticsOverview> {
  return request<AnalyticsOverview>(
    `/api/v1/app/analytics/overview?stationId=${encodeURIComponent(stationScope)}&period=${period}`,
    ctx,
  );
}