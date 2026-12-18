import { request, setCachedWorkspace } from "./core.ts";
import type { SessionContext, WorkspaceSnapshot, ShiftType, LeaveType, AttendanceState } from "../../types/erp.ts";

export async function upsertWeeklyShift(
  ctx: SessionContext,
  payload: {
    washerId: string;
    dateISO: string;
    shiftType: ShiftType;
    attendance?: AttendanceState;
    checkInTime?: string;
    note?: string;
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/planning/shifts",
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

export async function generateWeeklyRotation(
  ctx: SessionContext,
  payload: {
    weekStartISO: string;
    mode: "MATIN_SOIR_ALTERNE" | "EQUIPE_CONTINU";
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/planning/rotate",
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

export async function createStaffLeave(
  ctx: SessionContext,
  payload: {
    washerId: string;
    leaveType: LeaveType;
    startDateISO: string;
    endDateISO: string;
    reason: string;
  },
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    "/api/v1/app/planning/leaves",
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

export async function reviewStaffLeave(
  ctx: SessionContext,
  leaveId: string,
  status: "APPROUVE" | "REFUSE",
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/planning/leaves/${leaveId}`,
    ctx,
    { method: "PATCH", body: { status }, requireOnline: true },
  );
  setCachedWorkspace(ctx.tenantId, ctx.stationId, res.workspace);
  return res.workspace;
}