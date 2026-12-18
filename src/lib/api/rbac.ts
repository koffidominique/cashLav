import { request } from "./core.ts";
import type { SessionContext, Member, MemberPermission, Permission, Role } from "../../types/erp.ts";

export async function listMembers(ctx: SessionContext): Promise<Member[]> {
  return request<Member[]>("/api/v1/app/members", ctx);
}

export async function createMember(
  ctx: SessionContext,
  payload: { userId?: string; email?: string; role: string; status?: string },
): Promise<{
  ok: boolean;
  memberId: string;
  email?: string;
  message?: string;
}> {
  return request<{
    ok: boolean;
    memberId: string;
    email?: string;
    message?: string;
  }>("/api/v1/app/members", ctx, {
    method: "POST",
    body: payload,
    requireOnline: true,
  });
}

export async function updateMember(
  ctx: SessionContext,
  id: string,
  payload: { role?: string; status?: string },
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/members/${id}`, ctx, {
    method: "PATCH",
    body: payload,
    requireOnline: true,
  });
}

export async function getMemberPermissions(
  ctx: SessionContext,
  id: string,
): Promise<MemberPermission[]> {
  return request<MemberPermission[]>(
    `/api/v1/app/members/${id}/permissions`,
    ctx,
  );
}

export async function updateMemberPermissions(
  ctx: SessionContext,
  id: string,
  payload: { permissions: Record<string, boolean> },
): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(
    `/api/v1/app/members/${id}/permissions`,
    ctx,
    {
      method: "PUT",
      body: payload,
      requireOnline: true,
    },
  );
}

export async function listPermissions(
  ctx: SessionContext,
): Promise<Permission[]> {
  return request<Permission[]>("/api/v1/app/permissions", ctx);
}

export async function listRoles(ctx: SessionContext): Promise<Role[]> {
  return request<Role[]>("/api/v1/app/roles", ctx);
}

export async function createRole(
  ctx: SessionContext,
  payload: { name: string; slug: string; description?: string },
): Promise<{ ok: boolean; roleId: string }> {
  return request<{ ok: boolean; roleId: string }>("/api/v1/app/roles", ctx, {
    method: "POST",
    body: payload,
    requireOnline: true,
  });
}