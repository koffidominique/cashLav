import { request, setCachedWorkspace } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot, SmsGatewayProvider, SmsMessageLog } from "../../types/erp.ts";

export async function updateSmsGatewayConfig(
  ctx: SessionContext,
  payload: {
    enabled?: boolean;
    provider?: SmsGatewayProvider;
    senderId?: string;
    templateText?: string;
    costPerSmsFCFA?: number;
    simulateFailureRatePercent?: number;
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/sms/config",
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

export async function sendSmsNotification(
  ctx: SessionContext,
  payload: {
    ticketId?: string;
    recipientPhone?: string;
    clientName?: string;
    customMessage?: string;
    triggerType?: "MANUAL_RESEND" | "GATEWAY_TEST";
  },
): Promise<{ workspace: WorkspaceSnapshot; smsLog: SmsMessageLog }> {
  const res = await request<{
    workspace: WorkspaceSnapshot;
    smsLog: SmsMessageLog;
  }>("/api/v1/app/sms/send", ctx, {
    method: "POST",
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res;
}