import type { Router } from 'express';
import type { InventoryItem, LeaveType, ShiftType, WeeklyShiftAssignment } from '../../src/types/erp.ts';
import { findOpenSession, recomputeCashSession } from './helpers.ts';
import type { ErpRuntimeContext } from './types.ts';

export function registerInventoryAndPlanningRoutes(router: Router, ctx: ErpRuntimeContext): void {
  const { state } = ctx;

  router.post('/app/inventory', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as { name: string; unit: string; quantity: number; minThreshold: number; unitCostFCFA: number };
    const item: InventoryItem = {
      id: ctx.uid('inv'), tenantId: s.tenantId, stationId: s.stationId,
      sku: body.name.slice(0, 6).toUpperCase().replace(/\s+/g, '-') + '-' + Math.floor(Math.random() * 90 + 10),
      name: body.name.trim(), unit: body.unit || 'L',
      quantityMilli: Math.max(0, Math.round(body.quantity * 1000)),
      minThresholdMilli: Math.max(0, Math.round(body.minThreshold * 1000)),
      unitCostFCFA: Math.max(0, Math.round(body.unitCostFCFA)),
      updatedAt: new Date().toISOString(),
    };
    state.inventory.push(item);
    ctx.broadcastTenantEvent(s.tenantId);
    res.status(201).json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.post('/app/inventory/:itemId/restock', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const item = state.inventory.find((i) => i.id === req.params.itemId && i.tenantId === s.tenantId);
    if (!item) { res.status(404).json({ error: 'Article introuvable' }); return; }
    const quantityAdded = Math.max(0, Number(req.body?.quantityAdded ?? 0));
    item.quantityMilli += Math.round(quantityAdded * 1000);
    item.updatedAt = new Date().toISOString();
    if (req.body?.recordCashExpense) {
      const openSession = findOpenSession(ctx, s.tenantId, s.stationId);
      const cost = Math.round(quantityAdded * item.unitCostFCFA);
      if (openSession && cost > 0) {
        state.cashLedger.unshift({
          id: ctx.uid('led'), tenantId: s.tenantId, stationId: s.stationId, sessionId: openSession.id,
          expenseCategory: 'PRODUITS', entryType: 'EXPENSE_OUT', direction: 'OUT', amountFCFA: cost,
          cashReceivedFCFA: 0, changeReturnedFCFA: 0,
          reason: `Réapprovisionnement ${item.name} (+${quantityAdded} ${item.unit})`,
          idempotencyKey: idemKey ?? ctx.uid('idem'), operatorName: s.actorEmail, createdAt: new Date().toISOString(),
        });
        recomputeCashSession(ctx, openSession);
      }
    }
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.post('/app/inventory/:itemId/consume', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const item = state.inventory.find((i) => i.id === req.params.itemId && i.tenantId === s.tenantId);
    if (!item) { res.status(404).json({ error: 'Article introuvable' }); return; }
    const used = Math.max(0, Number(req.body?.quantityUsed ?? 0));
    item.quantityMilli = Math.max(0, item.quantityMilli - Math.round(used * 1000));
    item.updatedAt = new Date().toISOString();
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.patch('/app/inventory/:itemId/threshold', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const item = state.inventory.find((i) => i.id === req.params.itemId && i.tenantId === s.tenantId);
    if (!item) { res.status(404).json({ error: 'Article introuvable' }); return; }
    item.minThresholdMilli = Math.max(0, Math.round(Number(req.body?.minThreshold ?? 0) * 1000));
    item.updatedAt = new Date().toISOString();
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.delete('/app/inventory/:itemId', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idx = state.inventory.findIndex((i) => i.id === req.params.itemId && i.tenantId === s.tenantId);
    if (idx !== -1) state.inventory.splice(idx, 1);
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.put('/app/planning/shifts', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as {
      washerId: string; dateISO: string; shiftType: ShiftType;
      attendance?: WeeklyShiftAssignment['attendance']; checkInTime?: string; note?: string;
    };
    const dateObj = new Date(`${body.dateISO}T00:00:00Z`);
    const jsDay = dateObj.getUTCDay();
    const dayIndex = jsDay === 0 ? 6 : jsDay - 1;
    const weekStart = new Date(dateObj);
    weekStart.setUTCDate(dateObj.getUTCDate() - dayIndex);
    const weekStartISO = weekStart.toISOString().slice(0, 10);

    const existing = state.weeklyShifts.find(
      (x) => x.tenantId === s.tenantId && x.stationId === s.stationId && x.washerId === body.washerId && x.dateISO === body.dateISO,
    );
    const hours = body.shiftType === 'MATIN'
      ? { start: '07:00', end: '14:30' }
      : body.shiftType === 'APRES_MIDI' ? { start: '13:30', end: '21:00' } : { start: '08:00', end: '18:00' };

    if (existing) {
      existing.shiftType = body.shiftType;
      if (body.attendance) existing.attendance = body.attendance;
      if (body.checkInTime !== undefined) existing.checkInTime = body.checkInTime;
      if (body.note !== undefined) existing.note = body.note;
      existing.startTime = hours.start;
      existing.endTime = hours.end;
      existing.updatedBy = s.actorEmail;
      existing.updatedAt = new Date().toISOString();
    } else {
      state.weeklyShifts.push({
        id: ctx.uid('shf'), tenantId: s.tenantId, stationId: s.stationId, weekStartISO, dayIndex,
        dateISO: body.dateISO, washerId: body.washerId, shiftType: body.shiftType,
        attendance: body.attendance ?? 'PLANIFIE', startTime: hours.start, endTime: hours.end,
        checkInTime: body.checkInTime, note: body.note, updatedBy: s.actorEmail, updatedAt: new Date().toISOString(),
      });
    }
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.post('/app/planning/rotate', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as { weekStartISO: string; mode: 'MATIN_SOIR_ALTERNE' | 'EQUIPE_CONTINU' };
    const stationWashers = state.washers.filter((w) => w.tenantId === s.tenantId && w.stationId === s.stationId);
    const baseDate = new Date(`${body.weekStartISO}T00:00:00Z`);
    for (let dayIndex = 0; dayIndex < 7; dayIndex++) {
      const d = new Date(baseDate);
      d.setUTCDate(baseDate.getUTCDate() + dayIndex);
      const dateISO = d.toISOString().slice(0, 10);
      for (const w of stationWashers) {
        const isRest = dayIndex === 6;
        const shiftType: ShiftType = isRest
          ? 'REPOS_HEBDO'
          : body.mode === 'MATIN_SOIR_ALTERNE'
            ? (w.rotationGroup === 'EQUIPE_B' ? (dayIndex % 2 === 0 ? 'APRES_MIDI' : 'MATIN') : (dayIndex % 2 === 0 ? 'MATIN' : 'APRES_MIDI'))
            : 'JOURNEE';
        const idx = state.weeklyShifts.findIndex((x) => x.tenantId === s.tenantId && x.stationId === s.stationId && x.washerId === w.id && x.dateISO === dateISO);
        const assignment: WeeklyShiftAssignment = {
          id: idx >= 0 ? state.weeklyShifts[idx]!.id : ctx.uid('shf'),
          tenantId: s.tenantId, stationId: s.stationId, weekStartISO: body.weekStartISO, dayIndex, dateISO,
          washerId: w.id, shiftType, attendance: isRest ? 'CONGE' : 'PLANIFIE',
          startTime: shiftType === 'MATIN' ? '07:00' : shiftType === 'APRES_MIDI' ? '13:30' : '08:00',
          endTime: shiftType === 'MATIN' ? '14:30' : shiftType === 'APRES_MIDI' ? '21:00' : '18:00',
          updatedBy: s.actorEmail, updatedAt: new Date().toISOString(),
        };
        if (idx >= 0) state.weeklyShifts[idx] = assignment;
        else state.weeklyShifts.push(assignment);
      }
    }
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.post('/app/planning/leaves', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as { washerId: string; leaveType: LeaveType; startDateISO: string; endDateISO: string; reason: string };
    state.leaveRequests.unshift({
      id: ctx.uid('lv'), tenantId: s.tenantId, stationId: s.stationId, washerId: body.washerId,
      leaveType: body.leaveType, startDateISO: body.startDateISO, endDateISO: body.endDateISO,
      reason: body.reason, status: 'EN_ATTENTE', createdAt: new Date().toISOString(),
    });
    ctx.broadcastTenantEvent(s.tenantId);
    res.status(201).json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.patch('/app/planning/leaves/:leaveId', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const leave = state.leaveRequests.find((l) => l.id === req.params.leaveId && l.tenantId === s.tenantId);
    if (!leave) { res.status(404).json({ error: 'Demande de congé introuvable' }); return; }
    leave.status = req.body.status;
    leave.reviewedBy = s.actorEmail;
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });
}
