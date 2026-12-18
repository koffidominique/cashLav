import type { Router } from 'express';
import type { CashDenominationCount, CashSession, ExpenseCategory } from '../../src/types/erp.ts';
import { buildClosuresHistoryResponse } from './analyticsBuilder.ts';
import { findOpenSession, recomputeCashSession } from './helpers.ts';
import type { ErpRuntimeContext } from './types.ts';

export function registerCashRoutes(router: Router, ctx: ErpRuntimeContext): void {
  const { state } = ctx;

  router.post('/app/cash/open', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const cached = ctx.checkIdempotency(idemKey);
    if (cached) { res.json(cached); return; }
    if (findOpenSession(ctx, s.tenantId, s.stationId)) {
      res.status(409).json({ error: 'Une caisse est déjà ouverte pour cette station.' });
      return;
    }
    const openingFloatFCFA = Math.max(0, Math.round(Number(req.body?.openingFloatFCFA ?? 0)));
    const nowIso = new Date().toISOString();
    const session: CashSession = {
      id: ctx.uid('cs'), tenantId: s.tenantId, stationId: s.stationId, openedAt: nowIso,
      openingFloatFCFA, totalCashInFCFA: 0, totalCashOutFCFA: 0, totalRefundsFCFA: 0,
      expectedCashFCFA: openingFloatFCFA, openedBy: s.actorEmail, status: 'OUVERTE',
    };
    state.cashSessions.unshift(session);
    state.cashLedger.unshift({
      id: ctx.uid('led'), tenantId: s.tenantId, stationId: s.stationId, sessionId: session.id,
      entryType: 'OPENING_FLOAT', direction: 'IN', amountFCFA: openingFloatFCFA,
      cashReceivedFCFA: openingFloatFCFA, changeReturnedFCFA: 0, reason: 'Fond de caisse d’ouverture',
      idempotencyKey: idemKey ?? ctx.uid('idem'), operatorName: s.actorEmail, createdAt: nowIso,
    });
    ctx.appendAudit(s.tenantId, s.stationId, s.actorEmail, s.actorRole, 'CASH_OPEN', `Ouverture ${openingFloatFCFA} FCFA`);
    const payload = { workspace: ctx.buildWorkspace(s.tenantId, s.stationId) };
    ctx.saveIdempotency(idemKey, '/api/v1/app/cash/open', payload);
    ctx.broadcastTenantEvent(s.tenantId);
    res.json(payload);
  });

  router.post('/app/cash/payments', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const cached = ctx.checkIdempotency(idemKey);
    if (cached) { res.json(cached); return; }
    const openSession = findOpenSession(ctx, s.tenantId, s.stationId);
    if (!openSession) { res.status(409).json({ error: 'Veuillez ouvrir la caisse avant d’encaisser.' }); return; }

    const ticket = state.tickets.find((t) => t.id === req.body?.ticketId && t.tenantId === s.tenantId);
    if (!ticket) { res.status(404).json({ error: 'Ticket introuvable.' }); return; }
    if (ticket.status === 'PAYE_ESPECES') { res.status(409).json({ error: 'Ce ticket est déjà encaissé.' }); return; }

    const cashReceivedFCFA = Math.round(Number(req.body?.cashReceivedFCFA ?? ticket.totalFCFA));
    if (cashReceivedFCFA < ticket.totalFCFA) { res.status(400).json({ error: 'Montant reçu insuffisant.' }); return; }

    const nowIso = new Date().toISOString();
    ticket.status = 'PAYE_ESPECES';
    ticket.paidAt = nowIso;
    if (ticket.bayId) {
      const bay = state.bays.find((b) => b.id === ticket.bayId && b.currentTicketId === ticket.id);
      if (bay) { bay.status = 'LIBRE'; bay.currentTicketId = undefined; }
    }
    if (ticket.washerId) {
      const w = state.washers.find((x) => x.id === ticket.washerId);
      if (w && w.status === 'EN_POSTE') w.status = 'DISPONIBLE';
    }
    const cust = state.customers.find((c) => c.tenantId === s.tenantId && c.licensePlate.toUpperCase() === ticket.licensePlate.toUpperCase());
    if (cust) { cust.washCount += 1; cust.totalSpentFCFA += ticket.totalFCFA; cust.lastVisitAt = nowIso; }

    state.cashLedger.unshift({
      id: ctx.uid('led'), tenantId: s.tenantId, stationId: s.stationId, sessionId: openSession.id, ticketId: ticket.id,
      entryType: 'PAYMENT_IN', direction: 'IN', amountFCFA: ticket.totalFCFA, cashReceivedFCFA,
      changeReturnedFCFA: Math.max(0, cashReceivedFCFA - ticket.totalFCFA),
      reason: `Encaissement ticket ${ticket.ticketNumber} (${ticket.licensePlate})`,
      idempotencyKey: idemKey ?? ctx.uid('idem'), operatorName: s.actorEmail, createdAt: nowIso,
    });
    recomputeCashSession(ctx, openSession);
    const payload = { workspace: ctx.buildWorkspace(s.tenantId, s.stationId) };
    ctx.saveIdempotency(idemKey, '/api/v1/app/cash/payments', payload);
    ctx.broadcastTenantEvent(s.tenantId);
    res.json(payload);
  });

  router.post('/app/cash/refunds', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const cached = ctx.checkIdempotency(idemKey);
    if (cached) { res.json(cached); return; }
    const openSession = findOpenSession(ctx, s.tenantId, s.stationId);
    if (!openSession) { res.status(409).json({ error: 'Aucune session de caisse ouverte.' }); return; }

    const amountFCFA = Math.max(1, Math.round(Number(req.body?.amountFCFA ?? 0)));
    const reason = String(req.body?.reason ?? '').trim() || 'Remboursement compensatoire';
    const parentEntryId = typeof req.body?.parentEntryId === 'string' ? req.body.parentEntryId : undefined;
    state.cashLedger.unshift({
      id: ctx.uid('led'), tenantId: s.tenantId, stationId: s.stationId, sessionId: openSession.id, parentEntryId,
      entryType: 'REFUND_OUT', direction: 'OUT', amountFCFA, cashReceivedFCFA: 0, changeReturnedFCFA: amountFCFA,
      reason, idempotencyKey: idemKey ?? ctx.uid('idem'), operatorName: s.actorEmail, createdAt: new Date().toISOString(),
    });
    recomputeCashSession(ctx, openSession);
    const payload = { workspace: ctx.buildWorkspace(s.tenantId, s.stationId) };
    ctx.saveIdempotency(idemKey, '/api/v1/app/cash/refunds', payload);
    ctx.broadcastTenantEvent(s.tenantId);
    res.json(payload);
  });

  router.post('/app/cash/expenses', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const cached = ctx.checkIdempotency(idemKey);
    if (cached) { res.json(cached); return; }
    const openSession = findOpenSession(ctx, s.tenantId, s.stationId);
    if (!openSession) { res.status(409).json({ error: 'Aucune session de caisse ouverte.' }); return; }

    const amountFCFA = Math.max(1, Math.round(Number(req.body?.amountFCFA ?? 0)));
    const category = (req.body?.category ?? 'DIVERS') as ExpenseCategory;
    const description = String(req.body?.description ?? '').trim() || 'Dépense station';
    const washerId = typeof req.body?.washerId === 'string' ? req.body.washerId : undefined;
    state.cashLedger.unshift({
      id: ctx.uid('led'), tenantId: s.tenantId, stationId: s.stationId, sessionId: openSession.id,
      expenseCategory: category, washerId, entryType: 'EXPENSE_OUT', direction: 'OUT', amountFCFA,
      cashReceivedFCFA: 0, changeReturnedFCFA: 0, reason: description,
      idempotencyKey: idemKey ?? ctx.uid('idem'), operatorName: s.actorEmail, createdAt: new Date().toISOString(),
    });
    recomputeCashSession(ctx, openSession);
    const payload = { workspace: ctx.buildWorkspace(s.tenantId, s.stationId) };
    ctx.saveIdempotency(idemKey, '/api/v1/app/cash/expenses', payload);
    ctx.broadcastTenantEvent(s.tenantId);
    res.json(payload);
  });

  router.post('/app/cash/washer-payouts', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const cached = ctx.checkIdempotency(idemKey);
    if (cached) { res.json(cached); return; }
    const openSession = findOpenSession(ctx, s.tenantId, s.stationId);
    if (!openSession) { res.status(409).json({ error: 'Ouvrez la caisse avant de verser les commissions laveurs.' }); return; }

    const payouts = Array.isArray(req.body?.payouts)
      ? (req.body.payouts as Array<{ washerId: string; commissionSettledFCFA: number; tipFromDrawerFCFA: number; label?: string }>)
      : [];
    const note = typeof req.body?.note === 'string' ? req.body.note : '';
    const nowIso = new Date().toISOString();
    for (const p of payouts) {
      const amount = Math.round((p.commissionSettledFCFA || 0) + (p.tipFromDrawerFCFA || 0));
      if (amount <= 0) continue;
      const w = state.washers.find((x) => x.id === p.washerId);
      state.cashLedger.unshift({
        id: ctx.uid('led'), tenantId: s.tenantId, stationId: s.stationId, sessionId: openSession.id,
        expenseCategory: 'AVANCE_LAVEUR', washerId: p.washerId, entryType: 'EXPENSE_OUT', direction: 'OUT',
        amountFCFA: amount, cashReceivedFCFA: 0, changeReturnedFCFA: 0,
        reason: p.label || `Versement commission ${w?.fullName ?? p.washerId}${note ? ` — ${note}` : ''}`,
        idempotencyKey: `${idemKey ?? ctx.uid('idem')}-${p.washerId}`, operatorName: s.actorEmail, createdAt: nowIso,
      });
    }
    recomputeCashSession(ctx, openSession);
    const payload = { workspace: ctx.buildWorkspace(s.tenantId, s.stationId) };
    ctx.saveIdempotency(idemKey, '/api/v1/app/cash/washer-payouts', payload);
    ctx.broadcastTenantEvent(s.tenantId);
    res.json(payload);
  });

  router.post('/app/cash/close', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const cached = ctx.checkIdempotency(idemKey);
    if (cached) { res.json(cached); return; }
    const openSession = findOpenSession(ctx, s.tenantId, s.stationId);
    if (!openSession) { res.status(409).json({ error: 'Aucune session de caisse ouverte à clôturer.' }); return; }

    recomputeCashSession(ctx, openSession);
    const denom = req.body?.denominations as CashDenominationCount | undefined;
    const computedFromDenom = denom
      ? denom.b10000 * 10000 + denom.b5000 * 5000 + denom.b2000 * 2000 + denom.b1000 * 1000 + denom.b500 * 500 + denom.coins
      : undefined;
    const countedCashFCFA = typeof req.body?.countedCashFCFA === 'number'
      ? Math.round(req.body.countedCashFCFA)
      : computedFromDenom ?? openSession.expectedCashFCFA;

    openSession.status = 'CLOTUREE';
    openSession.closedAt = new Date().toISOString();
    openSession.closedBy = s.actorEmail;
    openSession.countedCashFCFA = countedCashFCFA;
    openSession.denominations = denom;
    openSession.varianceFCFA = countedCashFCFA - openSession.expectedCashFCFA;
    ctx.appendAudit(s.tenantId, s.stationId, s.actorEmail, s.actorRole, 'CASH_CLOSE', `Clôture Z : attendu ${openSession.expectedCashFCFA} FCFA, compté ${countedCashFCFA} FCFA`);
    const payload = { workspace: ctx.buildWorkspace(s.tenantId, s.stationId) };
    ctx.saveIdempotency(idemKey, '/api/v1/app/cash/close', payload);
    ctx.broadcastTenantEvent(s.tenantId);
    res.json(payload);
  });

  router.get('/app/cash/closures-history', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const stationParam = typeof req.query.stationId === 'string' ? req.query.stationId : s.stationId;
    const statusFilter = typeof req.query.status === 'string' ? req.query.status : 'ALL';
    const onlyVariance = req.query.onlyVariance === 'true';
    const dateFrom = typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined;
    const dateTo = typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined;
    res.json(buildClosuresHistoryResponse(state, s.tenantId, stationParam, statusFilter, onlyVariance, dateFrom, dateTo));
  });
}
