import { request } from "./core.ts";
import type { SessionContext, SupportTicket } from "../../types/erp.ts";

export async function createSupportTicket(
  ctx: SessionContext,
  payload: {
    title: string;
    description: string;
    category: "BUG" | "FEATURE" | "QUESTION" | "BILLING" | "OTHER";
    priority?: "LOW" | "MEDIUM" | "HIGH" | "URGENT";
  },
): Promise<SupportTicket> {
  return request<SupportTicket>("/api/v1/app/support", ctx, {
    method: "POST",
    body: payload,
    requireOnline: true,
  });
}

export async function listSupportTickets(
  ctx: SessionContext,
  params: { status?: string; page?: number; pageSize?: number },
): Promise<{ tickets: SupportTicket[]; total: number }> {
  const sp = new URLSearchParams();
  if (params.status) sp.set("status", params.status);
  if (params.page) sp.set("page", String(params.page));
  if (params.pageSize) sp.set("pageSize", String(params.pageSize));
  return request<{ tickets: SupportTicket[]; total: number }>(
    `/api/v1/app/support?${sp.toString()}`,
    ctx,
  );
}