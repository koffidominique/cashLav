import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { computeAnalyticsOverview } from './src/server/analytics.ts';
import {
  appendAuditLog,
  assertTenantActive,
  canTransitionTicket,
  createInitialState,
  getTenantAndPlan,
  loadERPState,
  nextTicketNumber,
  recalculateSessionFromLedger,
  saveERPState,
  updatePlanEntitlements,
} from './src/server/store.ts';
import type {
  BayStatus,
  CashDenominationCount,
  CashLedgerEntry,
  ExpenseCategory,
  PlanCode,
  PlanEntitlements,
  Station,
  TenantStatus,
  TicketStatus,
  UserRole,
  VehicleCategory,
  Washer,
  WasherStatus,
  WashTicket,
  WorkspaceSnapshot,
} from './src/types/erp.ts';

interface SSEClient {
  id: string;
  tenantId: string;
  res: express.Response;
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  let state = loadERPState();
  const sseClients: SSEClient[] = [];

  function broadcastEvent(tenantId: string, eventName: string, payload: Record<string, unknown>) {
    const data = `event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`;
    for (const client of sseClients) {
      if (client.tenantId === tenantId || client.tenantId === '*') {
        client.res.write(data);
      }
    }
  }

  function buildWorkspaceSnapshot(tenantId: string, requestedStationId?: string): WorkspaceSnapshot {
    const { tenant, plan } = getTenantAndPlan(state, tenantId);
    const tenantStations = state.stations.filter((s) => s.tenantId === tenantId);
    const activeStation =
      tenantStations.find((s) => s.id === requestedStationId) ?? tenantStations[0];
    if (!activeStation) {
      throw new Error('Aucune station configurée pour cette entreprise.');
    }

    const activeStationId = activeStation.id;
    return {
      tenant,
      plan,
      stations: tenantStations,
      activeStationId,
      bays: state.bays.filter((b) => b.tenantId === tenantId && b.stationId === activeStationId),
      packages: state.packages,
      options: state.options,
      washers: state.washers.filter(
        (w) => w.tenantId === tenantId && w.stationId === activeStationId
      ),
      tickets: state.tickets.filter(
        (t) => t.tenantId === tenantId && t.stationId === activeStationId
      ),
      cashSessions: state.cashSessions.filter(
        (s) => s.tenantId === tenantId && s.stationId === activeStationId
      ),
      cashLedger: state.cashLedger
        .filter((e) => e.tenantId === tenantId && e.stationId === activeStationId)
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      inventory: state.inventory.filter(
        (i) => i.tenantId === tenantId && i.stationId === activeStationId
      ),
      customers: state.customers.filter((c) => c.tenantId === tenantId),
    };
  }

  function getOpenSession(tenantId: string, stationId: string) {
    return state.cashSessions.find(
      (s) => s.tenantId === tenantId && s.stationId === stationId && s.status === 'OUVERTE'
    );
  }

  function getContext(req: express.Request) {
    const tenantId = String(req.header('x-tenant-id') || req.query.tenantId || 'tenant-lagunes');
    const stationId = String(req.header('x-station-id') || req.query.stationId || '');
    const actorRole = (req.header('x-actor-role') || 'TENANT_ADMIN') as UserRole;
    const actorEmail = String(req.header('x-actor-email') || 'gerant@lagunesclean.ci');
    const idempotencyKey = req.header('idempotency-key') || '';
    return { tenantId, stationId, actorRole, actorEmail, idempotencyKey };
  }

  function checkIdempotency(tenantId: string, key: string, res: express.Response): boolean {
    if (!key) return false;
    const composite = `${tenantId}:${key}`;
    const existing = state.idempotencyCache[composite];
    if (existing) {
      res.status(200).json(existing.response);
      return true;
    }
    return false;
  }

  function saveIdempotency(tenantId: string, key: string, endpoint: string, response: unknown) {
    if (!key) return;
    const composite = `${tenantId}:${key}`;
    state.idempotencyCache[composite] = {
      endpoint,
      createdAt: new Date().toISOString(),
      response,
    };
  }

  // Health & Version
  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', version: '2.0.0', currency: 'FCFA', paymentMode: 'CASH_ONLY' });
  });
  app.get('/ready', (_req, res) => {
    res.json({ ready: true, tenantsCount: state.tenants.length });
  });
  app.get('/api/v1/version', (_req, res) => {
    res.json({ name: 'WashFlow ERP', version: '2.0.0', currency: 'XOF' });
  });

  // Real-Time Server-Sent Events stream (isolated by tenantId)
  app.get('/api/v1/events', (req, res) => {
    const tenantId = String(req.query.tenantId || 'tenant-lagunes');
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const clientId = `sse-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    sseClients.push({ id: clientId, tenantId, res });
    res.write(`event: connected\ndata: ${JSON.stringify({ clientId, tenantId })}\n\n`);

    const keepAlive = setInterval(() => {
      res.write(`: ping\n\n`);
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      const idx = sseClients.findIndex((c) => c.id === clientId);
      if (idx !== -1) sseClients.splice(idx, 1);
    });
  });

  // Workspace snapshot scoped by tenant + station
  app.get('/api/v1/workspace', (req, res) => {
    try {
      const { tenantId, stationId } = getContext(req);
      const snapshot = buildWorkspaceSnapshot(tenantId, stationId || undefined);
      res.json(snapshot);
    } catch (err) {
      res.status(404).json({ error: err instanceof Error ? err.message : 'Workspace introuvable' });
    }
  });

  // Server-authoritative event-sourced analytics
  app.get('/api/v1/analytics/overview', (req, res) => {
    try {
      const { tenantId } = getContext(req);
      const { plan } = getTenantAndPlan(state, tenantId);
      const rawStation = String(req.query.stationId || 'ALL');
      const period = (String(req.query.period || '7d') as 'today' | '7d' | '30d');

      if (rawStation === 'ALL' && !plan.entitlements.allowCrossStationAnalytics) {
        // Fallback to first station if plan doesn't entitle cross-station consolidated view
        const firstStation = state.stations.find((s) => s.tenantId === tenantId);
        const overview = computeAnalyticsOverview(
          state,
          tenantId,
          firstStation?.id ?? 'ALL',
          period
        );
        res.json(overview);
        return;
      }

      const overview = computeAnalyticsOverview(state, tenantId, rawStation, period);
      res.json(overview);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur analytique' });
    }
  });

  // Create station (enforces centralized plan entitlement maxStations)
  app.post('/api/v1/stations', (req, res) => {
    try {
      const { tenantId, actorEmail, actorRole } = getContext(req);
      if (actorRole !== 'TENANT_ADMIN' && actorRole !== 'SUPERADMIN') {
        res.status(403).json({ error: 'Permission insuffisante pour créer une station.' });
        return;
      }
      const { plan } = assertTenantActive(state, tenantId);
      const existingCount = state.stations.filter((s) => s.tenantId === tenantId).length;
      if (existingCount >= plan.entitlements.maxStations) {
        res.status(403).json({
          error: `Limite du plan ${plan.name} atteinte (${plan.entitlements.maxStations} station(s) max). Contactez le SuperAdmin pour évoluer.`,
        });
        return;
      }

      const { name, commune, code } = req.body as { name: string; commune: string; code?: string };
      if (!name?.trim() || !commune?.trim()) {
        res.status(400).json({ error: 'Nom et commune requis.' });
        return;
      }

      const stationId = `st-${Date.now()}`;
      const newStation = {
        id: stationId,
        tenantId,
        code: (code || `ST-${existingCount + 1}`).toUpperCase(),
        name: name.trim(),
        commune: commune.trim(),
        isActive: true,
        createdAt: new Date().toISOString(),
      };
      state.stations.push(newStation);

      // Provision 2 default bays and basic stock for new station
      state.bays.push(
        { id: `bay-${stationId}-1`, tenantId, stationId, name: 'Baie 1', bayType: 'Haute Pression', status: 'LIBRE' },
        { id: `bay-${stationId}-2`, tenantId, stationId, name: 'Baie 2', bayType: 'Complet & Cire', status: 'LIBRE' }
      );
      state.inventory.push(
        { id: `inv-shampoo-${stationId}`, tenantId, stationId, sku: 'SHAMPOO', name: 'Shampoing Mousse Active (20L)', unit: 'L', quantityMilli: 20000, minThresholdMilli: 5000, unitCostFCFA: 1850, updatedAt: new Date().toISOString() },
        { id: `inv-wax-${stationId}`, tenantId, stationId, sku: 'WAX', name: 'Cire Brillance Carnauba', unit: 'L', quantityMilli: 5000, minThresholdMilli: 3000, unitCostFCFA: 4500, updatedAt: new Date().toISOString() },
        { id: `inv-rim-${stationId}`, tenantId, stationId, sku: 'RIM', name: 'Nettoyant Jantes & Moteur', unit: 'L', quantityMilli: 10000, minThresholdMilli: 4000, unitCostFCFA: 2600, updatedAt: new Date().toISOString() }
      );

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'STATION_CREATED',
        details: `Nouvelle station ${newStation.name} (${newStation.commune})`,
      });

      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'station_created', stationId });
      res.status(201).json({ station: newStation, workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(403).json({ error: err instanceof Error ? err.message : 'Erreur création station' });
    }
  });

  // Create wash order (with idempotency key + station isolation + integer XOF pricing)
  app.post('/api/v1/orders', (req, res) => {
    try {
      const { tenantId, stationId, idempotencyKey, actorEmail, actorRole } = getContext(req);
      const { plan } = assertTenantActive(state, tenantId);
      if (checkIdempotency(tenantId, idempotencyKey, res)) return;

      const station = state.stations.find((s) => s.id === stationId && s.tenantId === tenantId);
      if (!station) {
        res.status(403).json({ error: 'Station invalide ou n’appartenant pas à votre entreprise.' });
        return;
      }

      const {
        licensePlate,
        vehicleModel,
        category,
        clientName,
        clientPhone,
        packageId,
        extraOptionIds = [],
        bayId,
        washerId,
      } = req.body as {
        licensePlate: string;
        vehicleModel: string;
        category: VehicleCategory;
        clientName: string;
        clientPhone: string;
        packageId: string;
        extraOptionIds?: string[];
        bayId?: string;
        washerId?: string;
      };

      const cleanPlate = (licensePlate || '').trim().toUpperCase();
      if (!cleanPlate) {
        res.status(400).json({ error: 'Plaque d’immatriculation requise.' });
        return;
      }

      const pkg = state.packages.find((p) => p.id === packageId);
      if (!pkg) {
        res.status(400).json({ error: 'Formule introuvable.' });
        return;
      }

      if (bayId) {
        const bay = state.bays.find(
          (b) => b.id === bayId && b.tenantId === tenantId && b.stationId === stationId
        );
        if (!bay) {
          res.status(403).json({ error: 'Baie introuvable pour cette station.' });
          return;
        }
        if (bay.status !== 'LIBRE') {
          res.status(409).json({ error: `${bay.name} est déjà occupée ou en maintenance.` });
          return;
        }
      }

      if (washerId) {
        const washer = state.washers.find(
          (w) => w.id === washerId && w.tenantId === tenantId && w.stationId === stationId
        );
        if (!washer) {
          res.status(403).json({ error: 'Laveur n’appartenant pas à cette station.' });
          return;
        }
      }

      const selectedOpts = state.options.filter((o) => extraOptionIds.includes(o.id));
      const optionsPriceFCFA = selectedOpts.reduce((s, o) => s + o.priceFCFA, 0);
      const basePriceFCFA = pkg.pricesFCFA[category] ?? pkg.pricesFCFA.BERLINE;

      const loyaltyCustomer = plan.entitlements.allowLoyaltyCRM
        ? state.customers.find((c) => c.tenantId === tenantId && c.licensePlate === cleanPlate)
        : undefined;
      const isLoyaltyFree = Boolean(
        loyaltyCustomer && loyaltyCustomer.washCount > 0 && loyaltyCustomer.washCount % 10 === 9
      );
      const discountFCFA = isLoyaltyFree ? basePriceFCFA : 0;
      const totalFCFA = Math.max(0, basePriceFCFA - discountFCFA + optionsPriceFCFA);

      const now = new Date().toISOString();
      const ticket: WashTicket = {
        id: `t-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        tenantId,
        stationId,
        ticketNumber: nextTicketNumber(state),
        licensePlate: cleanPlate,
        vehicleModel: (vehicleModel || 'Véhicule').trim(),
        category,
        clientName: (clientName || 'Client Passage').trim(),
        clientPhone: (clientPhone || '+225').trim(),
        packageId: pkg.id,
        packageName: pkg.name,
        extraOptions: selectedOpts.map((o) => o.name),
        bayId: bayId || undefined,
        washerId: washerId || undefined,
        status: bayId ? 'EN_LAVAGE' : 'EN_ATTENTE',
        basePriceFCFA,
        optionsPriceFCFA,
        discountFCFA,
        totalFCFA,
        isLoyaltyFree,
        washerCommissionFCFA: Math.round(
          ((basePriceFCFA + optionsPriceFCFA) * pkg.commissionRatePercent) / 100
        ),
        idempotencyKey: idempotencyKey || undefined,
        createdAt: now,
        startedAt: bayId ? now : undefined,
      };

      if (bayId) {
        const bay = state.bays.find((b) => b.id === bayId)!;
        bay.status = 'OCCUPEE';
        bay.currentTicketId = ticket.id;
      }
      if (washerId && bayId) {
        const washer = state.washers.find((w) => w.id === washerId);
        if (washer) washer.status = 'EN_POSTE';
      }

      state.tickets.unshift(ticket);
      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'ORDER_CREATED',
        details: `Ticket ${ticket.ticketNumber} · ${ticket.licensePlate} · ${ticket.totalFCFA} FCFA`,
      });

      const responsePayload = {
        ticket,
        workspace: buildWorkspaceSnapshot(tenantId, stationId),
      };
      saveIdempotency(tenantId, idempotencyKey, 'POST /api/v1/orders', responsePayload);
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'order_created', stationId });
      res.status(201).json(responsePayload);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur création commande' });
    }
  });

  // Transition order status
  app.patch('/api/v1/orders/:id/status', (req, res) => {
    try {
      const { tenantId, stationId } = getContext(req);
      assertTenantActive(state, tenantId);
      const ticket = state.tickets.find(
        (t) => t.id === req.params.id && t.tenantId === tenantId && t.stationId === stationId
      );
      if (!ticket) {
        res.status(404).json({ error: 'Commande introuvable dans cette station.' });
        return;
      }

      const { status, bayId, washerId, cancelReason } = req.body as {
        status: TicketStatus;
        bayId?: string;
        washerId?: string;
        cancelReason?: string;
      };

      if (!canTransitionTicket(ticket.status, status)) {
        res.status(409).json({ error: `Transition ${ticket.status} → ${status} interdite.` });
        return;
      }

      if (status === 'EN_LAVAGE') {
        const targetBayId = bayId || ticket.bayId;
        const bay = state.bays.find(
          (b) => b.id === targetBayId && b.tenantId === tenantId && b.stationId === stationId
        );
        if (!bay || bay.status !== 'LIBRE') {
          res.status(409).json({ error: 'Veuillez sélectionner une baie libre de cette station.' });
          return;
        }
        bay.status = 'OCCUPEE';
        bay.currentTicketId = ticket.id;
        ticket.bayId = bay.id;
        ticket.startedAt = new Date().toISOString();
        if (washerId) ticket.washerId = washerId;
        if (ticket.washerId) {
          const w = state.washers.find((x) => x.id === ticket.washerId);
          if (w) w.status = 'EN_POSTE';
        }
      }

      if (status === 'PRET_A_ENCAISSER' || status === 'ANNULE') {
        if (ticket.bayId) {
          const bay = state.bays.find((b) => b.id === ticket.bayId);
          if (bay && bay.currentTicketId === ticket.id) {
            bay.status = 'LIBRE';
            bay.currentTicketId = undefined;
          }
        }
        if (ticket.washerId) {
          const busy = state.tickets.some(
            (other) =>
              other.id !== ticket.id &&
              other.washerId === ticket.washerId &&
              (other.status === 'EN_LAVAGE' || other.status === 'FINITION')
          );
          if (!busy) {
            const w = state.washers.find((x) => x.id === ticket.washerId);
            if (w && w.status === 'EN_POSTE') w.status = 'DISPONIBLE';
          }
        }
      }

      if (status === 'ANNULE') {
        ticket.cancelReason = cancelReason || 'Annulé par opérateur';
      }

      ticket.status = status;
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'order_status', stationId });
      res.json({ ticket, workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur statut commande' });
    }
  });

  // Cash Register: Open
  app.post('/api/v1/cash/open', (req, res) => {
    try {
      const { tenantId, stationId, idempotencyKey, actorEmail, actorRole } = getContext(req);
      assertTenantActive(state, tenantId);
      if (checkIdempotency(tenantId, idempotencyKey, res)) return;

      if (getOpenSession(tenantId, stationId)) {
        res.status(409).json({ error: 'Une caisse est déjà ouverte pour cette station.' });
        return;
      }

      const floatAmount = Math.max(0, Math.round(Number(req.body.openingFloatFCFA) || 0));
      const now = new Date().toISOString();
      const sessionId = `sess-${Date.now()}`;
      const session = {
        id: sessionId,
        tenantId,
        stationId,
        openedAt: now,
        openingFloatFCFA: floatAmount,
        totalCashInFCFA: 0,
        totalCashOutFCFA: 0,
        totalRefundsFCFA: 0,
        expectedCashFCFA: floatAmount,
        openedBy: actorEmail,
        status: 'OUVERTE' as const,
      };

      if (floatAmount > 0) {
        state.cashLedger.unshift({
          id: `led-${Date.now()}`,
          tenantId,
          stationId,
          sessionId,
          entryType: 'OPENING_FLOAT',
          direction: 'IN',
          amountFCFA: floatAmount,
          cashReceivedFCFA: floatAmount,
          changeReturnedFCFA: 0,
          reason: 'Ouverture de caisse espèces (Fond initial)',
          idempotencyKey: idempotencyKey || `open-${sessionId}`,
          operatorName: actorEmail,
          createdAt: now,
        });
      }

      recalculateSessionFromLedger(session, state.cashLedger);
      state.cashSessions.push(session);

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'CASH_SESSION_OPENED',
        details: `Fond initial ${floatAmount} FCFA`,
      });

      const payload = { session, workspace: buildWorkspaceSnapshot(tenantId, stationId) };
      saveIdempotency(tenantId, idempotencyKey, 'POST /api/v1/cash/open', payload);
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'cash_opened', stationId });
      res.status(201).json(payload);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur ouverture caisse' });
    }
  });

  // Cash Register: Irreversible Cash Payment (with idempotency + idempotent stock deduction)
  app.post('/api/v1/cash/payments', (req, res) => {
    try {
      const { tenantId, stationId, idempotencyKey, actorEmail, actorRole } = getContext(req);
      assertTenantActive(state, tenantId);
      if (checkIdempotency(tenantId, idempotencyKey, res)) return;

      const session = getOpenSession(tenantId, stationId);
      if (!session) {
        res.status(409).json({ error: 'Caisse fermée sur cette station. Veuillez ouvrir la caisse.' });
        return;
      }

      const { ticketId, cashReceivedFCFA } = req.body as {
        ticketId: string;
        cashReceivedFCFA: number;
      };

      const ticket = state.tickets.find(
        (t) => t.id === ticketId && t.tenantId === tenantId && t.stationId === stationId
      );
      if (!ticket) {
        res.status(404).json({ error: 'Commande introuvable pour cette station.' });
        return;
      }
      if (!canTransitionTicket(ticket.status, 'PAYE_ESPECES')) {
        res.status(409).json({ error: 'Cette commande n’est pas éligible à un encaissement.' });
        return;
      }

      const received = Math.round(Number(cashReceivedFCFA));
      if (!Number.isFinite(received) || received < ticket.totalFCFA) {
        res.status(400).json({ error: 'Montant en espèces insuffisant.' });
        return;
      }

      const now = new Date().toISOString();
      const changeReturned = received - ticket.totalFCFA;

      ticket.status = 'PAYE_ESPECES';
      ticket.paidAt = now;

      if (ticket.bayId) {
        const bay = state.bays.find((b) => b.id === ticket.bayId);
        if (bay && bay.currentTicketId === ticket.id) {
          bay.status = 'LIBRE';
          bay.currentTicketId = undefined;
        }
      }

      let ledgerEntry: CashLedgerEntry | null = null;
      if (ticket.totalFCFA > 0) {
        ledgerEntry = {
          id: `led-pay-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          tenantId,
          stationId,
          sessionId: session.id,
          ticketId: ticket.id,
          entryType: 'PAYMENT_IN',
          direction: 'IN',
          amountFCFA: ticket.totalFCFA,
          cashReceivedFCFA: received,
          changeReturnedFCFA: changeReturned,
          reason: `Encaissement espèces ${ticket.ticketNumber} (${ticket.licensePlate})`,
          idempotencyKey: idempotencyKey || `pay-${ticket.id}`,
          operatorName: actorEmail,
          createdAt: now,
        };
        state.cashLedger.unshift(ledgerEntry);
      }

      recalculateSessionFromLedger(session, state.cashLedger);

      // Idempotent inventory deduction (never deducts twice for the same ticketId + item)
      const pkg = state.packages.find((p) => p.id === ticket.packageId);
      if (pkg) {
        const deductSpec = [
          { sku: 'SHAMPOO', ml: pkg.shampooMl },
          { sku: 'WAX', ml: pkg.waxMl },
          { sku: 'RIM', ml: pkg.rimCleanerMl },
        ];
        for (const spec of deductSpec) {
          if (spec.ml <= 0) continue;
          const item = state.inventory.find(
            (i) => i.tenantId === tenantId && i.stationId === stationId && i.sku === spec.sku
          );
          if (!item) continue;
          const alreadyDeducted = state.inventoryConsumptions.some(
            (c) => c.ticketId === ticket.id && c.inventoryItemId === item.id
          );
          if (!alreadyDeducted) {
            item.quantityMilli = Math.max(0, item.quantityMilli - spec.ml);
            item.updatedAt = now;
            state.inventoryConsumptions.push({
              id: `cons-${Date.now()}-${spec.sku}`,
              tenantId,
              stationId,
              ticketId: ticket.id,
              inventoryItemId: item.id,
              quantityMilliDeducted: spec.ml,
              costFCFA: Math.round((spec.ml * item.unitCostFCFA) / 1000),
              createdAt: now,
            });
          }
        }
      }

      // Loyalty update
      const existingCust = state.customers.find(
        (c) => c.tenantId === tenantId && c.licensePlate === ticket.licensePlate
      );
      if (existingCust) {
        existingCust.washCount += 1;
        existingCust.totalSpentFCFA += ticket.totalFCFA;
        existingCust.lastVisitAt = now;
      } else {
        state.customers.unshift({
          tenantId,
          licensePlate: ticket.licensePlate,
          clientName: ticket.clientName,
          clientPhone: ticket.clientPhone,
          vehicleModel: ticket.vehicleModel,
          category: ticket.category,
          washCount: 1,
          totalSpentFCFA: ticket.totalFCFA,
          lastVisitAt: now,
        });
      }

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'CASH_PAYMENT_RECORDED',
        details: `${ticket.ticketNumber} · +${ticket.totalFCFA} FCFA (reçu ${received}, rendu ${changeReturned})`,
      });

      const responsePayload = {
        ticket,
        ledgerEntry,
        workspace: buildWorkspaceSnapshot(tenantId, stationId),
      };
      saveIdempotency(tenantId, idempotencyKey, 'POST /api/v1/cash/payments', responsePayload);
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'payment_recorded', stationId });
      res.status(201).json(responsePayload);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur encaissement' });
    }
  });

  // Cash Register: Compensating Refund (NEVER deletes/mutates original payment!)
  app.post('/api/v1/cash/refunds', (req, res) => {
    try {
      const { tenantId, stationId, idempotencyKey, actorEmail, actorRole } = getContext(req);
      const { plan } = assertTenantActive(state, tenantId);
      if (!plan.entitlements.allowCompensatingRefunds) {
        res.status(403).json({ error: 'Les remboursements ne sont pas inclus dans votre plan actuel.' });
        return;
      }
      if (actorRole !== 'TENANT_ADMIN' && actorRole !== 'STATION_MANAGER' && actorRole !== 'SUPERADMIN') {
        res.status(403).json({ error: 'Seul un gérant ou administrateur peut autoriser un remboursement.' });
        return;
      }
      if (checkIdempotency(tenantId, idempotencyKey, res)) return;

      const session = getOpenSession(tenantId, stationId);
      if (!session) {
        res.status(409).json({ error: 'La caisse doit être ouverte pour effectuer un remboursement espèces.' });
        return;
      }

      const { parentEntryId, amountFCFA, reason } = req.body as {
        parentEntryId: string;
        amountFCFA: number;
        reason: string;
      };

      const refundAmt = Math.round(Number(amountFCFA));
      if (!reason?.trim() || refundAmt <= 0) {
        res.status(400).json({ error: 'Motif et montant positif obligatoires.' });
        return;
      }

      const original = state.cashLedger.find(
        (e) =>
          e.id === parentEntryId &&
          e.tenantId === tenantId &&
          e.stationId === stationId &&
          e.entryType === 'PAYMENT_IN'
      );
      if (!original) {
        res.status(404).json({ error: 'Écriture d’encaissement d’origine introuvable.' });
        return;
      }

      const alreadyRefunded = state.cashLedger
        .filter((e) => e.parentEntryId === original.id && e.entryType === 'REFUND_OUT')
        .reduce((s, e) => s + e.amountFCFA, 0);

      if (alreadyRefunded + refundAmt > original.amountFCFA) {
        res.status(409).json({
          error: `Remboursement impossible : solde remboursable restant ${original.amountFCFA - alreadyRefunded} FCFA.`,
        });
        return;
      }

      const refundEntry: CashLedgerEntry = {
        id: `led-ref-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        tenantId,
        stationId,
        sessionId: session.id,
        ticketId: original.ticketId,
        entryType: 'REFUND_OUT',
        direction: 'OUT',
        amountFCFA: refundAmt,
        cashReceivedFCFA: 0,
        changeReturnedFCFA: 0,
        reason: `Remboursement compensatoire : ${reason.trim()}`,
        parentEntryId: original.id,
        idempotencyKey: idempotencyKey || `ref-${Date.now()}`,
        operatorName: actorEmail,
        createdAt: new Date().toISOString(),
      };

      state.cashLedger.unshift(refundEntry);
      recalculateSessionFromLedger(session, state.cashLedger);

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'COMPENSATING_REFUND_CREATED',
        details: `-${refundAmt} FCFA sur ${original.id} (${reason.trim()})`,
      });

      const responsePayload = {
        refundEntry,
        workspace: buildWorkspaceSnapshot(tenantId, stationId),
      };
      saveIdempotency(tenantId, idempotencyKey, 'POST /api/v1/cash/refunds', responsePayload);
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'refund_recorded', stationId });
      res.status(201).json(responsePayload);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur remboursement' });
    }
  });

  // Cash Register: Expense Out
  app.post('/api/v1/cash/expenses', (req, res) => {
    try {
      const { tenantId, stationId, idempotencyKey, actorEmail, actorRole } = getContext(req);
      assertTenantActive(state, tenantId);
      if (checkIdempotency(tenantId, idempotencyKey, res)) return;

      const session = getOpenSession(tenantId, stationId);
      if (!session) {
        res.status(409).json({ error: 'Caisse fermée sur cette station.' });
        return;
      }

      const { category, description, amountFCFA, washerId } = req.body as {
        category: ExpenseCategory;
        description: string;
        amountFCFA: number;
        washerId?: string;
      };
      const amt = Math.round(Number(amountFCFA));
      if (!description?.trim() || !Number.isFinite(amt) || amt <= 0) {
        res.status(400).json({ error: 'Libellé et montant positif requis.' });
        return;
      }

      const entry: CashLedgerEntry = {
        id: `led-exp-${Date.now()}`,
        tenantId,
        stationId,
        sessionId: session.id,
        expenseCategory: category,
        washerId: category === 'AVANCE_LAVEUR' ? washerId : undefined,
        entryType: 'EXPENSE_OUT',
        direction: 'OUT',
        amountFCFA: amt,
        cashReceivedFCFA: 0,
        changeReturnedFCFA: 0,
        reason: description.trim(),
        idempotencyKey: idempotencyKey || `exp-${Date.now()}`,
        operatorName: actorEmail,
        createdAt: new Date().toISOString(),
      };

      state.cashLedger.unshift(entry);
      recalculateSessionFromLedger(session, state.cashLedger);

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'CASH_EXPENSE_RECORDED',
        details: `-${amt} FCFA (${category}) : ${description.trim()}`,
      });

      const responsePayload = { entry, workspace: buildWorkspaceSnapshot(tenantId, stationId) };
      saveIdempotency(tenantId, idempotencyKey, 'POST /api/v1/cash/expenses', responsePayload);
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'expense_recorded', stationId });
      res.status(201).json(responsePayload);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur dépense' });
    }
  });

  // Cash Register: End-of-Shift Washer Tip & Commission Batch Payout (Irreversible Ledger)
  app.post('/api/v1/cash/washer-payouts', (req, res) => {
    try {
      const { tenantId, stationId, idempotencyKey, actorEmail, actorRole } = getContext(req);
      assertTenantActive(state, tenantId);
      if (checkIdempotency(tenantId, idempotencyKey, res)) return;

      const session = getOpenSession(tenantId, stationId);
      if (!session) {
        res.status(409).json({
          error: 'Veuillez ouvrir la caisse espèces sur cette station avant de décaisser les paies.',
        });
        return;
      }

      const { payouts, note } = req.body as {
        payouts: Array<{
          washerId: string;
          commissionSettledFCFA: number;
          tipFromDrawerFCFA: number;
          label?: string;
        }>;
        note?: string;
      };

      if (!Array.isArray(payouts) || payouts.length === 0) {
        res.status(400).json({ error: 'Aucun versement laveur fourni.' });
        return;
      }

      const now = new Date().toISOString();
      const createdEntries: CashLedgerEntry[] = [];
      let totalDisbursed = 0;

      for (const item of payouts) {
        const washer = state.washers.find(
          (w) => w.id === item.washerId && w.tenantId === tenantId && w.stationId === stationId
        );
        if (!washer) {
          res.status(403).json({ error: 'Laveur introuvable dans cette station.' });
          return;
        }

        const commAmt = Math.max(0, Math.round(Number(item.commissionSettledFCFA) || 0));
        const tipAmt = Math.max(0, Math.round(Number(item.tipFromDrawerFCFA) || 0));

        if (commAmt > 0) {
          const entry: CashLedgerEntry = {
            id: `led-payw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            tenantId,
            stationId,
            sessionId: session.id,
            expenseCategory: 'AVANCE_LAVEUR',
            washerId: washer.id,
            entryType: 'EXPENSE_OUT',
            direction: 'OUT',
            amountFCFA: commAmt,
            cashReceivedFCFA: 0,
            changeReturnedFCFA: 0,
            reason: item.label?.trim() || `Règlement commission fin de service — ${washer.fullName}`,
            idempotencyKey: `${idempotencyKey || Date.now()}-comm-${washer.id}`,
            operatorName: actorEmail,
            createdAt: now,
          };
          state.cashLedger.unshift(entry);
          createdEntries.push(entry);
          totalDisbursed += commAmt;
        }

        if (tipAmt > 0) {
          const entry: CashLedgerEntry = {
            id: `led-tipw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            tenantId,
            stationId,
            sessionId: session.id,
            expenseCategory: 'DIVERS',
            washerId: washer.id,
            entryType: 'EXPENSE_OUT',
            direction: 'OUT',
            amountFCFA: tipAmt,
            cashReceivedFCFA: 0,
            changeReturnedFCFA: 0,
            reason: `Pourboire fin de service — ${washer.fullName}`,
            idempotencyKey: `${idempotencyKey || Date.now()}-tip-${washer.id}`,
            operatorName: actorEmail,
            createdAt: now,
          };
          state.cashLedger.unshift(entry);
          createdEntries.push(entry);
          totalDisbursed += tipAmt;
        }
      }

      if (createdEntries.length === 0) {
        res.status(400).json({ error: 'Aucun montant positif à décaisser en caisse.' });
        return;
      }

      recalculateSessionFromLedger(session, state.cashLedger);
      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'WASHER_PAYOUTS_RECORDED',
        details: `${createdEntries.length} écriture(s) · -${totalDisbursed} FCFA${note ? ` (${note.trim()})` : ''}`,
      });

      const responsePayload = {
        entries: createdEntries,
        workspace: buildWorkspaceSnapshot(tenantId, stationId),
      };
      saveIdempotency(tenantId, idempotencyKey, 'POST /api/v1/cash/washer-payouts', responsePayload);
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'washer_payouts_recorded', stationId });
      res.status(201).json(responsePayload);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur versement laveurs' });
    }
  });

  // Cash Register: Z-Closure with CFA bill denomination counting
  app.post('/api/v1/cash/close', (req, res) => {
    try {
      const { tenantId, stationId, idempotencyKey, actorEmail, actorRole } = getContext(req);
      assertTenantActive(state, tenantId);
      if (checkIdempotency(tenantId, idempotencyKey, res)) return;

      const session = getOpenSession(tenantId, stationId);
      if (!session) {
        res.status(404).json({ error: 'Aucune session ouverte sur cette station.' });
        return;
      }

      const { countedCashFCFA, denominations } = req.body as {
        countedCashFCFA?: number;
        denominations?: CashDenominationCount;
      };

      recalculateSessionFromLedger(session, state.cashLedger);
      const counted = denominations
        ? denominations.b10000 * 10000 +
          denominations.b5000 * 5000 +
          denominations.b2000 * 2000 +
          denominations.b1000 * 1000 +
          denominations.b500 * 500 +
          denominations.coins
        : Math.round(Number(countedCashFCFA));

      if (!Number.isFinite(counted) || counted < 0) {
        res.status(400).json({ error: 'Montant physique compté invalide.' });
        return;
      }

      session.countedCashFCFA = counted;
      session.denominations = denominations;
      session.varianceFCFA = counted - session.expectedCashFCFA;
      session.closedAt = new Date().toISOString();
      session.closedBy = actorEmail;
      session.status = 'CLOTUREE';

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'CASH_SESSION_CLOSED',
        details: `Théorique ${session.expectedCashFCFA} · Compté ${counted} · Écart ${session.varianceFCFA} FCFA`,
      });

      const payload = { session, workspace: buildWorkspaceSnapshot(tenantId, stationId) };
      saveIdempotency(tenantId, idempotencyKey, 'POST /api/v1/cash/close', payload);
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'cash_closed', stationId });
      res.json(payload);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur clôture Z' });
    }
  });

  // Bays, Washers, Inventory (strictly station-scoped)
  app.patch('/api/v1/bays/:id', (req, res) => {
    try {
      const { tenantId, stationId } = getContext(req);
      assertTenantActive(state, tenantId);
      const bay = state.bays.find(
        (b) => b.id === req.params.id && b.tenantId === tenantId && b.stationId === stationId
      );
      if (!bay) {
        res.status(404).json({ error: 'Baie introuvable sur cette station.' });
        return;
      }
      if (bay.status === 'OCCUPEE') {
        res.status(409).json({ error: 'Baie occupée par un lavage actif.' });
        return;
      }
      bay.status = req.body.status as BayStatus;
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'bay_updated', stationId });
      res.json({ bay, workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur baie' });
    }
  });

  app.post('/api/v1/washers', (req, res) => {
    try {
      const { tenantId, stationId } = getContext(req);
      assertTenantActive(state, tenantId);
      const { fullName, phone, specialty } = req.body as {
        fullName: string;
        phone: string;
        specialty: string;
      };
      if (!fullName?.trim()) {
        res.status(400).json({ error: 'Nom complet requis.' });
        return;
      }
      const washer: Washer = {
        id: `w-${Date.now()}`,
        tenantId,
        stationId,
        fullName: fullName.trim(),
        phone: (phone || '+225').trim(),
        specialty: (specialty || 'Lavage Complet').trim(),
        status: 'DISPONIBLE',
      };
      state.washers.push(washer);
      saveERPState(state);
      res.status(201).json({ washer, workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur ajout laveur' });
    }
  });

  app.patch('/api/v1/washers/:id/status', (req, res) => {
    try {
      const { tenantId, stationId } = getContext(req);
      assertTenantActive(state, tenantId);
      const washer = state.washers.find(
        (w) => w.id === req.params.id && w.tenantId === tenantId && w.stationId === stationId
      );
      if (!washer) {
        res.status(404).json({ error: 'Laveur introuvable sur cette station.' });
        return;
      }
      washer.status = req.body.status as WasherStatus;
      saveERPState(state);
      res.json({ washer, workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur statut laveur' });
    }
  });

  app.post('/api/v1/inventory/:id/restock', (req, res) => {
    try {
      const { tenantId, stationId, idempotencyKey, actorEmail } = getContext(req);
      const { plan } = assertTenantActive(state, tenantId);
      if (!plan.entitlements.allowInventoryModule) {
        res.status(403).json({ error: 'Module stocks non inclus dans votre abonnement.' });
        return;
      }
      if (checkIdempotency(tenantId, idempotencyKey, res)) return;

      const item = state.inventory.find(
        (i) => i.id === req.params.id && i.tenantId === tenantId && i.stationId === stationId
      );
      if (!item) {
        res.status(404).json({ error: 'Produit introuvable dans cette station.' });
        return;
      }

      const qtyUnits = Math.round(Number(req.body.quantityAdded));
      const recordCashExpense = Boolean(req.body.recordCashExpense);
      if (!Number.isFinite(qtyUnits) || qtyUnits <= 0) {
        res.status(400).json({ error: 'Quantité invalide.' });
        return;
      }

      item.quantityMilli += qtyUnits * 1000;
      item.updatedAt = new Date().toISOString();

      if (recordCashExpense) {
        const session = getOpenSession(tenantId, stationId);
        if (!session) {
          res.status(409).json({ error: 'Ouvrez la caisse pour décaisser le réapprovisionnement.' });
          return;
        }
        const cost = qtyUnits * item.unitCostFCFA;
        state.cashLedger.unshift({
          id: `led-inv-${Date.now()}`,
          tenantId,
          stationId,
          sessionId: session.id,
          expenseCategory: 'PRODUITS',
          entryType: 'EXPENSE_OUT',
          direction: 'OUT',
          amountFCFA: cost,
          cashReceivedFCFA: 0,
          changeReturnedFCFA: 0,
          reason: `Réappro ${item.name} (+${qtyUnits} ${item.unit})`,
          idempotencyKey: idempotencyKey || `inv-${Date.now()}`,
          operatorName: actorEmail,
          createdAt: new Date().toISOString(),
        });
        recalculateSessionFromLedger(session, state.cashLedger);
      }

      const payload = { item, workspace: buildWorkspaceSnapshot(tenantId, stationId) };
      saveIdempotency(tenantId, idempotencyKey, 'POST /api/v1/inventory/restock', payload);
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'inventory_restocked', stationId });
      res.json(payload);
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur stock' });
    }
  });

  // ================= SETTINGS APIs (COMPANY, STATION, BAYS, TARIFFS) =================
  app.patch('/api/v1/settings/company', (req, res) => {
    try {
      const { tenantId, stationId, actorEmail, actorRole } = getContext(req);
      if (actorRole === 'CASHIER') {
        res.status(403).json({ error: 'Accès refusé : un caissier ne peut pas modifier les paramètres station.' });
        return;
      }
      const { tenant } = assertTenantActive(state, tenantId);
      const station = state.stations.find((s) => s.id === stationId && s.tenantId === tenantId);
      if (!station) {
        res.status(404).json({ error: 'Station introuvable.' });
        return;
      }

      const {
        tenantName,
        ownerEmail,
        stationName,
        stationCode,
        commune,
        phone,
        receiptFooter,
        defaultOpeningFloatFCFA,
      } = req.body as {
        tenantName?: string;
        ownerEmail?: string;
        stationName?: string;
        stationCode?: string;
        commune?: string;
        phone?: string;
        receiptFooter?: string;
        defaultOpeningFloatFCFA?: number;
      };

      if (actorRole === 'TENANT_ADMIN' || actorRole === 'SUPERADMIN') {
        if (tenantName?.trim()) tenant.name = tenantName.trim();
        if (ownerEmail?.trim()) tenant.ownerEmail = ownerEmail.trim();
      }
      if (stationName?.trim()) station.name = stationName.trim();
      if (stationCode?.trim()) station.code = stationCode.trim().toUpperCase();
      if (commune?.trim()) station.commune = commune.trim();
      if (typeof phone === 'string') station.phone = phone.trim();
      if (typeof receiptFooter === 'string') station.receiptFooter = receiptFooter.trim();
      if (typeof defaultOpeningFloatFCFA === 'number' && Number.isFinite(defaultOpeningFloatFCFA)) {
        station.defaultOpeningFloatFCFA = Math.max(0, Math.round(defaultOpeningFloatFCFA));
      }

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'SETTINGS_COMPANY_UPDATED',
        details: `Paramètres mis à jour (${station.name} · ${station.code})`,
      });
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'settings_updated', stationId });
      res.json({ workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur paramètres' });
    }
  });

  app.post('/api/v1/settings/bays', (req, res) => {
    try {
      const { tenantId, stationId, actorEmail, actorRole } = getContext(req);
      if (actorRole === 'CASHIER') {
        res.status(403).json({ error: 'Seul un gérant ou manager peut ajouter une baie.' });
        return;
      }
      assertTenantActive(state, tenantId);
      const station = state.stations.find((s) => s.id === stationId && s.tenantId === tenantId);
      if (!station) {
        res.status(404).json({ error: 'Station introuvable.' });
        return;
      }

      const { name, bayType } = req.body as { name: string; bayType: string };
      if (!name?.trim()) {
        res.status(400).json({ error: 'Nom du poste requis.' });
        return;
      }

      const bay = {
        id: `bay-${stationId}-${Date.now()}`,
        tenantId,
        stationId,
        name: name.trim(),
        bayType: (bayType || 'Haute Pression').trim(),
        status: 'LIBRE' as BayStatus,
      };
      state.bays.push(bay);

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'BAY_CREATED',
        details: `Nouveau poste ${bay.name} (${bay.bayType})`,
      });
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'bay_created', stationId });
      res.status(201).json({ bay, workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur création baie' });
    }
  });

  app.patch('/api/v1/settings/bays/:id', (req, res) => {
    try {
      const { tenantId, stationId, actorEmail, actorRole } = getContext(req);
      if (actorRole === 'CASHIER') {
        res.status(403).json({ error: 'Permission insuffisante pour modifier une baie.' });
        return;
      }
      assertTenantActive(state, tenantId);
      const bay = state.bays.find(
        (b) => b.id === req.params.id && b.tenantId === tenantId && b.stationId === stationId
      );
      if (!bay) {
        res.status(404).json({ error: 'Baie introuvable dans cette station.' });
        return;
      }
      const { name, bayType } = req.body as { name?: string; bayType?: string };
      if (name?.trim()) bay.name = name.trim();
      if (bayType?.trim()) bay.bayType = bayType.trim();

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'BAY_UPDATED',
        details: `Poste ${bay.name} (${bay.bayType})`,
      });
      saveERPState(state);
      broadcastEvent(tenantId, 'erp_updated', { type: 'bay_updated', stationId });
      res.json({ bay, workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur modification baie' });
    }
  });

  app.put('/api/v1/settings/tariffs', (req, res) => {
    try {
      const { tenantId, stationId, actorEmail, actorRole } = getContext(req);
      if (actorRole !== 'TENANT_ADMIN' && actorRole !== 'SUPERADMIN') {
        res.status(403).json({
          error: 'Seul le Gérant Entreprise (ou SuperAdmin) peut modifier la grille tarifaire FCFA.',
        });
        return;
      }
      assertTenantActive(state, tenantId);

      const { packages, options } = req.body as {
        packages: Array<{
          id: string;
          durationMinutes: number;
          commissionRatePercent: number;
          pricesFCFA: Record<VehicleCategory, number>;
        }>;
        options?: Array<{ id: string; priceFCFA: number }>;
      };

      if (!Array.isArray(packages)) {
        res.status(400).json({ error: 'Liste des formules invalide.' });
        return;
      }

      const cats: VehicleCategory[] = ['BERLINE', 'SUV_4X4', 'PICKUP', 'MOTO', 'MINICAR'];
      for (const patch of packages) {
        const target = state.packages.find((p) => p.id === patch.id);
        if (!target) continue;
        target.durationMinutes = Math.max(5, Math.min(240, Math.round(Number(patch.durationMinutes) || target.durationMinutes)));
        target.commissionRatePercent = Math.max(0, Math.min(80, Math.round(Number(patch.commissionRatePercent) || 0)));
        for (const c of cats) {
          const val = Math.round(Number(patch.pricesFCFA?.[c]));
          if (Number.isFinite(val) && val >= 0) {
            target.pricesFCFA[c] = val;
          }
        }
      }

      if (Array.isArray(options)) {
        for (const optPatch of options) {
          const opt = state.options.find((o) => o.id === optPatch.id);
          if (!opt) continue;
          const val = Math.round(Number(optPatch.priceFCFA));
          if (Number.isFinite(val) && val >= 0) {
            opt.priceFCFA = val;
          }
        }
      }

      appendAuditLog(state, {
        tenantId,
        stationId,
        actorEmail,
        actorRole,
        action: 'TARIFFS_UPDATED',
        details: `Grille tarifaire FCFA et taux commissions mis à jour`,
      });
      saveERPState(state);
      broadcastEvent('*', 'erp_updated', { type: 'tariffs_updated', tenantId });
      res.json({ workspace: buildWorkspaceSnapshot(tenantId, stationId) });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur mise à jour tarifs' });
    }
  });

  // ================= SUPERADMIN SAAS PORTAL APIs =================
  function requireSuperAdmin(req: express.Request, res: express.Response): boolean {
    const role = req.header('x-actor-role');
    if (role !== 'SUPERADMIN') {
      res.status(403).json({ error: 'Accès réservé au SuperAdmin WashFlow.' });
      return false;
    }
    return true;
  }

  app.get('/api/v1/superadmin/overview', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const now = new Date();
    const tenantsEnriched = state.tenants.map((t) => {
      const stationCount = state.stations.filter((s) => s.tenantId === t.id).length;
      const monthlyCashCollectedFCFA = state.cashLedger
        .filter(
          (e) =>
            e.tenantId === t.id &&
            e.entryType === 'PAYMENT_IN' &&
            new Date(e.createdAt).getMonth() === now.getMonth()
        )
        .reduce((s, e) => s + e.amountFCFA, 0);
      const totalTicketsCount = state.tickets.filter((tk) => tk.tenantId === t.id).length;
      return { ...t, stationCount, monthlyCashCollectedFCFA, totalTicketsCount };
    });

    res.json({
      plans: state.plans,
      tenants: tenantsEnriched,
      stations: state.stations,
      subscriptionPayments: state.subscriptionPayments,
      auditLogs: state.auditLogs,
    });
  });

  // Update centralized subscription plan limits & pricing dynamically without code change
  app.put('/api/v1/superadmin/plans/:code', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    try {
      const code = req.params.code as PlanCode;
      const { monthlyPriceFCFA, entitlements } = req.body as {
        monthlyPriceFCFA: number;
        entitlements: PlanEntitlements;
      };
      const updated = updatePlanEntitlements(state, code, monthlyPriceFCFA, entitlements);
      appendAuditLog(state, {
        actorEmail: req.header('x-actor-email') || 'superadmin@washflow.ci',
        actorRole: 'SUPERADMIN',
        action: 'PLAN_ENTITLEMENTS_UPDATED',
        details: `Plan ${code} mis à jour (${updated.monthlyPriceFCFA} FCFA, maxStations=${updated.entitlements.maxStations})`,
      });
      saveERPState(state);
      broadcastEvent('*', 'erp_updated', { type: 'plan_updated', planCode: code });
      res.json({ plan: updated });
    } catch (err) {
      res.status(400).json({ error: err instanceof Error ? err.message : 'Erreur plan' });
    }
  });

  // Create new tenant + initial station
  app.post('/api/v1/superadmin/tenants', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const { name, ownerEmail, planCode, initialStationName, initialCommune } = req.body as {
      name: string;
      ownerEmail: string;
      planCode: PlanCode;
      initialStationName: string;
      initialCommune: string;
    };
    if (!name?.trim() || !ownerEmail?.trim()) {
      res.status(400).json({ error: 'Raison sociale et email requis.' });
      return;
    }
    const tenantId = `tenant-${Date.now()}`;
    const nextMonth = new Date();
    nextMonth.setDate(nextMonth.getDate() + 30);
    const tenant = {
      id: tenantId,
      name: name.trim(),
      slug: name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      planCode: planCode || 'STARTER',
      status: 'ACTIVE' as TenantStatus,
      ownerEmail: ownerEmail.trim(),
      subscriptionEndsAt: nextMonth.toISOString(),
      createdAt: new Date().toISOString(),
    };
    const stationId = `st-${Date.now()}`;
    const station: Station = {
      id: stationId,
      tenantId,
      code: 'ST-01',
      name: (initialStationName || `${name.trim()} Centrale`).trim(),
      commune: (initialCommune || 'Abidjan').trim(),
      isActive: true,
      createdAt: new Date().toISOString(),
    };
    state.tenants.push(tenant);
    state.stations.push(station);
    state.bays.push(
      { id: `bay-${stationId}-1`, tenantId, stationId, name: 'Baie 1', bayType: 'Haute Pression', status: 'LIBRE' },
      { id: `bay-${stationId}-2`, tenantId, stationId, name: 'Baie 2', bayType: 'Complet', status: 'LIBRE' }
    );
    state.inventory.push({
      id: `inv-shampoo-${stationId}`,
      tenantId,
      stationId,
      sku: 'SHAMPOO',
      name: 'Shampoing Mousse Active (20L)',
      unit: 'L',
      quantityMilli: 20000,
      minThresholdMilli: 5000,
      unitCostFCFA: 1850,
      updatedAt: new Date().toISOString(),
    });
    appendAuditLog(state, {
      tenantId,
      stationId,
      actorEmail: req.header('x-actor-email') || 'superadmin@washflow.ci',
      actorRole: 'SUPERADMIN',
      action: 'TENANT_CREATED',
      details: `Entreprise ${tenant.name} (${tenant.planCode}) créée avec station ${station.name}`,
    });
    saveERPState(state);
    res.status(201).json({ tenant, station });
  });

  app.patch('/api/v1/superadmin/tenants/:id/status', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const tenant = state.tenants.find((t) => t.id === req.params.id);
    if (!tenant) {
      res.status(404).json({ error: 'Entreprise introuvable.' });
      return;
    }
    const status = req.body.status as TenantStatus;
    tenant.status = status;
    appendAuditLog(state, {
      tenantId: tenant.id,
      actorEmail: req.header('x-actor-email') || 'superadmin@washflow.ci',
      actorRole: 'SUPERADMIN',
      action: status === 'SUSPENDED' ? 'TENANT_SUSPENDED' : 'TENANT_ACTIVATED',
      details: `Statut entreprise ${tenant.name} → ${status}`,
    });
    saveERPState(state);
    broadcastEvent(tenant.id, 'erp_updated', { type: 'tenant_status', status });
    res.json({ tenant });
  });

  app.patch('/api/v1/superadmin/tenants/:id/plan', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const tenant = state.tenants.find((t) => t.id === req.params.id);
    if (!tenant) {
      res.status(404).json({ error: 'Entreprise introuvable.' });
      return;
    }
    const planCode = req.body.planCode as PlanCode;
    if (!state.plans.some((p) => p.code === planCode)) {
      res.status(400).json({ error: 'Plan invalide.' });
      return;
    }
    tenant.planCode = planCode;
    appendAuditLog(state, {
      tenantId: tenant.id,
      actorEmail: req.header('x-actor-email') || 'superadmin@washflow.ci',
      actorRole: 'SUPERADMIN',
      action: 'TENANT_PLAN_CHANGED',
      details: `Offre ${tenant.name} → ${planCode}`,
    });
    saveERPState(state);
    broadcastEvent(tenant.id, 'erp_updated', { type: 'tenant_plan', planCode });
    res.json({ tenant });
  });

  app.post('/api/v1/superadmin/subscription-payments', (req, res) => {
    if (!requireSuperAdmin(req, res)) return;
    const { tenantId, planCode, amountFCFA, periodLabel, reference } = req.body as {
      tenantId: string;
      planCode: PlanCode;
      amountFCFA: number;
      periodLabel: string;
      reference: string;
    };
    const tenant = state.tenants.find((t) => t.id === tenantId);
    if (!tenant) {
      res.status(404).json({ error: 'Entreprise introuvable.' });
      return;
    }
    const payment = {
      id: `subpay-${Date.now()}`,
      tenantId,
      planCode,
      amountFCFA: Math.round(Number(amountFCFA)),
      periodLabel: periodLabel.trim(),
      reference: reference.trim(),
      recordedBy: req.header('x-actor-email') || 'superadmin@washflow.ci',
      paidAt: new Date().toISOString(),
    };
    state.subscriptionPayments.unshift(payment);
    const ends = new Date();
    ends.setDate(ends.getDate() + 30);
    tenant.subscriptionEndsAt = ends.toISOString();
    tenant.planCode = planCode;
    tenant.status = 'ACTIVE';

    appendAuditLog(state, {
      tenantId,
      actorEmail: payment.recordedBy,
      actorRole: 'SUPERADMIN',
      action: 'SUBSCRIPTION_PAYMENT_RECORDED',
      details: `${payment.amountFCFA} FCFA (${payment.periodLabel}) · Réf ${payment.reference}`,
    });
    saveERPState(state);
    res.status(201).json({ payment });
  });

  app.post('/api/v1/reset-demo', (_req, res) => {
    state = createInitialState();
    saveERPState(state);
    res.json({ ok: true });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WashFlow ERP v2.0 server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
