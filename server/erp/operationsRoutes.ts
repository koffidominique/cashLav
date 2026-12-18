import type { Request, Response, Router } from 'express';
import type {
  BayStatus,
  SmsMessageLog,
  TicketStatus,
  VehicleCategory,
  WashTicket,
  WasherRotationGroup,
  WasherStatus,
  WasherTeamRole,
} from '../../src/types/erp.ts';
import { buildAnalyticsOverview } from './analyticsBuilder.ts';
import { deductInventoryForTicket, triggerSms } from './helpers.ts';
import type { ErpRuntimeContext } from './types.ts';

export function createOrderHandler(ctx: ErpRuntimeContext) {
  return function handleCreateOrder(req: Request, res: Response): void {
    const s = ctx.resolveSessionFromRequest(req);
    const idemKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const cached = ctx.checkIdempotency(idemKey);
    if (cached) {
      res.json(cached);
      return;
    }

    const body = (req.body ?? {}) as Record<string, unknown>;
    const packageId = String(body.packageId ?? body.servicePackageId ?? ctx.state.packages[0]?.id ?? '');
    const pkg = ctx.state.packages.find((p) => p.id === packageId) ?? ctx.state.packages[0]!;
    const category = (body.category ?? body.vehicleCategory ?? 'BERLINE') as VehicleCategory;
    const extraOptionIds = Array.isArray(body.extraOptionIds) ? body.extraOptionIds.map(String) : [];
    const selectedOptions = ctx.state.options.filter((o) => extraOptionIds.includes(o.id));
    const licensePlate = String(body.licensePlate ?? body.vehiclePlate ?? 'AB-000-CI').trim().toUpperCase();
    const vehicleModel = String(body.vehicleModel ?? 'Véhicule').trim() || 'Véhicule';
    const clientName = String(body.clientName ?? 'Client Passage').trim() || 'Client Passage';
    const clientPhone = String(body.clientPhone ?? '').trim();
    const bayId = typeof body.bayId === 'string' && body.bayId ? body.bayId : undefined;
    const washerId = typeof body.washerId === 'string' && body.washerId ? body.washerId : undefined;

    const existingCustomer = ctx.state.customers.find(
      (c) => c.tenantId === s.tenantId && c.licensePlate.toUpperCase() === licensePlate,
    );
    const tenant = ctx.state.tenants.find((t) => t.id === s.tenantId);
    const plan = ctx.state.plans.find((p) => p.code === tenant?.planCode);
    const isLoyaltyFree = Boolean(
      plan?.entitlements.allowLoyaltyCRM && existingCustomer && existingCustomer.washCount > 0 && existingCustomer.washCount % 10 === 9,
    );

    const basePriceFCFA = pkg.pricesFCFA[category] ?? pkg.pricesFCFA.BERLINE;
    const optionsPriceFCFA = selectedOptions.reduce((sum, o) => sum + o.priceFCFA, 0);
    const discountFCFA = isLoyaltyFree ? basePriceFCFA : 0;
    const totalFCFA = Math.max(0, basePriceFCFA + optionsPriceFCFA - discountFCFA);
    const washerCommissionFCFA = Math.round((basePriceFCFA * pkg.commissionRatePercent) / 100);

    const station = ctx.state.stations.find((st) => st.id === s.stationId);
    const stationPrefix = (station?.code ?? 'TKT').slice(0, 3).toUpperCase();
    const count = ctx.state.tickets.filter((t) => t.stationId === s.stationId).length + 1;
    const nowIso = new Date().toISOString();

    const ticket: WashTicket = {
      id: ctx.uid('tkt'),
      tenantId: s.tenantId,
      stationId: s.stationId,
      ticketNumber: `${stationPrefix}-${String(count).padStart(3, '0')}`,
      licensePlate, vehicleModel, category, clientName, clientPhone,
      packageId: pkg.id, packageName: pkg.name, extraOptions: selectedOptions.map((o) => o.name),
      bayId, washerId, status: bayId ? 'EN_LAVAGE' : 'EN_ATTENTE',
      basePriceFCFA, optionsPriceFCFA, discountFCFA, totalFCFA, isLoyaltyFree,
      washerCommissionFCFA, idempotencyKey: idemKey, createdAt: nowIso,
      startedAt: bayId ? nowIso : undefined,
    };
    ctx.state.tickets.unshift(ticket);

    if (bayId) {
      const bay = ctx.state.bays.find((b) => b.id === bayId && b.stationId === s.stationId);
      if (bay) { bay.status = 'OCCUPEE'; bay.currentTicketId = ticket.id; }
      deductInventoryForTicket(ctx, ticket);
    }
    if (washerId) {
      const w = ctx.state.washers.find((x) => x.id === washerId);
      if (w) w.status = 'EN_POSTE';
    }
    if (!existingCustomer && licensePlate) {
      ctx.state.customers.push({
        tenantId: s.tenantId, licensePlate, clientName, clientPhone,
        vehicleModel, category, washCount: 0, totalSpentFCFA: 0, lastVisitAt: nowIso,
      });
    }

    const payload = { workspace: ctx.buildWorkspace(s.tenantId, s.stationId) };
    ctx.saveIdempotency(idemKey, '/api/v1/app/orders', payload);
    ctx.broadcastTenantEvent(s.tenantId);
    res.status(201).json(payload);
  };
}

export function registerOperationsRoutes(router: Router, ctx: ErpRuntimeContext): void {
  const handleCreateOrder = createOrderHandler(ctx);

  router.get('/app/workspace', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    res.json(ctx.buildWorkspace(s.tenantId, s.stationId));
  });

  router.get('/app/analytics/overview', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const stationParam = typeof req.query.stationId === 'string' ? req.query.stationId : s.stationId;
    const periodParam = req.query.period === 'today' || req.query.period === '30d' ? req.query.period : '7d';
    res.json(buildAnalyticsOverview(ctx.state, s.tenantId, stationParam, periodParam));
  });

  router.get('/stations/:stationId/snapshot', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const station = ctx.state.stations.find((st) => st.tenantId === s.tenantId && st.id === req.params.stationId);
    if (!station) { res.status(404).json({ error: 'Station not found' }); return; }
    res.json({ stationId: station.id, status: 'online', station });
  });

  router.post('/app/orders', handleCreateOrder);
  router.post('/tickets', handleCreateOrder);

  router.patch('/app/orders/:ticketId/status', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const ticket = ctx.state.tickets.find((t) => t.id === req.params.ticketId && t.tenantId === s.tenantId);
    if (!ticket) { res.status(404).json({ error: 'Ticket introuvable' }); return; }

    const body = (req.body ?? {}) as { status: TicketStatus; bayId?: string; washerId?: string; cancelReason?: string };
    const prevBayId = ticket.bayId;
    ticket.status = body.status;
    if (body.bayId !== undefined) ticket.bayId = body.bayId || undefined;
    if (body.washerId !== undefined) ticket.washerId = body.washerId || undefined;
    if (body.cancelReason !== undefined) ticket.cancelReason = body.cancelReason;

    if (body.status === 'EN_LAVAGE') {
      if (!ticket.startedAt) ticket.startedAt = new Date().toISOString();
      if (ticket.bayId) {
        const bay = ctx.state.bays.find((b) => b.id === ticket.bayId);
        if (bay) { bay.status = 'OCCUPEE'; bay.currentTicketId = ticket.id; }
      }
      if (ticket.washerId) {
        const w = ctx.state.washers.find((x) => x.id === ticket.washerId);
        if (w) w.status = 'EN_POSTE';
      }
      deductInventoryForTicket(ctx, ticket);
    }

    if (body.status === 'FINITION') deductInventoryForTicket(ctx, ticket);

    if (body.status === 'PRET_A_ENCAISSER' || body.status === 'PAYE_ESPECES' || body.status === 'ANNULE') {
      const bayToFree = ctx.state.bays.find((b) => b.id === (prevBayId ?? ticket.bayId) && b.currentTicketId === ticket.id);
      if (bayToFree) { bayToFree.status = 'LIBRE'; bayToFree.currentTicketId = undefined; }
      if (ticket.washerId) {
        const w = ctx.state.washers.find((x) => x.id === ticket.washerId);
        if (w && w.status === 'EN_POSTE') w.status = 'DISPONIBLE';
      }
    }

    let smsLog: SmsMessageLog | null = null;
    const smsCfg = ctx.state.smsConfigs.find((c) => c.tenantId === s.tenantId);
    if (smsCfg?.enabled && (body.status === 'FINITION' || body.status === 'PRET_A_ENCAISSER') && ticket.clientPhone && !ctx.ticketSmsSent.has(ticket.id)) {
      ctx.ticketSmsSent.add(ticket.id);
      smsLog = triggerSms(ctx, s.tenantId, ticket.stationId, s.actorEmail, 'AUTO_VEHICLE_READY', { ticket });
    }

    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId), smsLog });
  });

  router.patch('/app/bays/:bayId', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const bay = ctx.state.bays.find((b) => b.id === req.params.bayId && b.tenantId === s.tenantId);
    if (!bay) { res.status(404).json({ error: 'Baie introuvable' }); return; }
    bay.status = req.body.status as BayStatus;
    if (bay.status !== 'OCCUPEE') bay.currentTicketId = undefined;
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.post('/app/washers', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as { fullName: string; phone: string; specialty: string; teamRole?: WasherTeamRole; rotationGroup?: WasherRotationGroup };
    if (!body.fullName?.trim() || !body.phone?.trim()) { res.status(400).json({ error: 'Nom complet et téléphone requis.' }); return; }
    ctx.state.washers.push({
      id: ctx.uid('wsh'), tenantId: s.tenantId, stationId: s.stationId, fullName: body.fullName.trim(),
      phone: body.phone.trim(), specialty: body.specialty?.trim() || 'Lavage général', status: 'DISPONIBLE',
      teamRole: body.teamRole ?? 'LAVEUR', rotationGroup: body.rotationGroup ?? 'EQUIPE_A',
    });
    ctx.broadcastTenantEvent(s.tenantId);
    res.status(201).json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.patch('/app/washers/:washerId/status', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const washer = ctx.state.washers.find((w) => w.id === req.params.washerId && w.tenantId === s.tenantId);
    if (!washer) { res.status(404).json({ error: 'Laveur introuvable' }); return; }
    washer.status = req.body.status as WasherStatus;
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.patch('/app/washers/:washerId/role', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const washer = ctx.state.washers.find((w) => w.id === req.params.washerId && w.tenantId === s.tenantId);
    if (!washer) { res.status(404).json({ error: 'Laveur introuvable' }); return; }
    if (req.body.teamRole) washer.teamRole = req.body.teamRole as WasherTeamRole;
    if (req.body.rotationGroup) washer.rotationGroup = req.body.rotationGroup as WasherRotationGroup;
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });
}
