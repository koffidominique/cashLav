import type { Router } from 'express';
import type {
  AdminPlan,
  BusinessVehicleCategory,
  Customer,
  PlanCode,
  PlanEntitlements,
  Service,
  SubscriptionInfo,
  SubscriptionPlanConfig,
  SubscriptionRequest,
  SuperAdminOverview,
  SuperAdminTenant,
  SupportTicket,
  TenantStatus,
  Vehicle,
  WashOrder,
  WashOrderStatus,
} from '../../src/types/erp.ts';
import { createOrderHandler } from './operationsRoutes.ts';
import type { ErpRuntimeContext } from './types.ts';

export function registerCatalogSupportAndAdminRoutes(router: Router, ctx: ErpRuntimeContext): void {
  const { state, vehicleCategories, catalogServices, crmCustomers, crmVehicles, subscriptionRequests, supportTickets } = ctx;
  const handleCreateOrder = createOrderHandler(ctx);

  router.get('/app/vehicle-categories', (req, res) => res.json(vehicleCategories.get(ctx.resolveSessionFromRequest(req).tenantId) ?? []));
  router.post('/app/vehicle-categories', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const list = vehicleCategories.get(s.tenantId) ?? [];
    const cat: BusinessVehicleCategory = {
      id: ctx.uid('vcat'), name: String(req.body?.name ?? 'Catégorie'), slug: String(req.body?.slug ?? 'CAT').toUpperCase(),
      description: String(req.body?.description ?? ''), displayOrder: Number(req.body?.displayOrder ?? list.length + 1),
      isActive: true, createdAt: new Date().toISOString(),
    };
    list.push(cat);
    vehicleCategories.set(s.tenantId, list);
    res.status(201).json({ ok: true, id: cat.id });
  });
  router.patch('/app/vehicle-categories/:id', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const cat = (vehicleCategories.get(s.tenantId) ?? []).find((c) => c.id === req.params.id);
    if (cat) Object.assign(cat, req.body);
    res.json({ ok: true });
  });

  router.get('/app/services', (req, res) => res.json(catalogServices.get(ctx.resolveSessionFromRequest(req).tenantId) ?? []));
  router.post('/app/services', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const list = catalogServices.get(s.tenantId) ?? [];
    const srv: Service = {
      id: ctx.uid('srv'), categoryId: req.body?.categoryId, name: String(req.body?.name ?? 'Formule'),
      description: String(req.body?.description ?? ''), durationMinutes: Number(req.body?.durationMinutes ?? 30),
      commissionRate: Number(req.body?.commissionRate ?? 30), shampooMl: Number(req.body?.shampooMl ?? 100),
      waxMl: Number(req.body?.waxMl ?? 0), rimCleanerMl: Number(req.body?.rimCleanerMl ?? 0),
      isActive: true, displayOrder: Number(req.body?.displayOrder ?? list.length + 1), createdAt: new Date().toISOString(),
    };
    list.push(srv);
    catalogServices.set(s.tenantId, list);
    res.status(201).json({ ok: true, id: srv.id });
  });
  router.patch('/app/services/:id', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const srv = (catalogServices.get(s.tenantId) ?? []).find((x) => x.id === req.params.id);
    if (srv) Object.assign(srv, req.body);
    res.json({ ok: true });
  });

  router.get('/app/customers', (req, res) => res.json(crmCustomers.get(ctx.resolveSessionFromRequest(req).tenantId) ?? []));
  router.post('/app/customers', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const list = crmCustomers.get(s.tenantId) ?? [];
    const c: Customer = {
      id: ctx.uid('cust'), name: String(req.body?.name ?? 'Client'), phone: String(req.body?.phone ?? ''),
      email: req.body?.email, address: req.body?.address, vehiclePlate: req.body?.vehiclePlate,
      vehicleModel: req.body?.vehicleModel, category: req.body?.category, totalSpentFCFA: 0, washCount: 0, createdAt: new Date().toISOString(),
    };
    list.unshift(c);
    crmCustomers.set(s.tenantId, list);
    res.status(201).json({ ok: true, id: c.id });
  });
  router.patch('/app/customers/:id', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const c = (crmCustomers.get(s.tenantId) ?? []).find((x) => x.id === req.params.id);
    if (c) Object.assign(c, req.body);
    res.json({ ok: true });
  });

  router.get('/app/vehicles', (req, res) => res.json(crmVehicles.get(ctx.resolveSessionFromRequest(req).tenantId) ?? []));
  router.post('/app/vehicles', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const list = crmVehicles.get(s.tenantId) ?? [];
    const v: Vehicle = {
      id: ctx.uid('veh'), customerId: req.body?.customerId, licensePlate: String(req.body?.licensePlate ?? ''),
      model: String(req.body?.model ?? ''), categoryId: req.body?.categoryId, isActive: true, createdAt: new Date().toISOString(),
    };
    list.unshift(v);
    crmVehicles.set(s.tenantId, list);
    res.status(201).json({ ok: true, id: v.id });
  });
  router.patch('/app/vehicles/:id', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const v = (crmVehicles.get(s.tenantId) ?? []).find((x) => x.id === req.params.id);
    if (v) Object.assign(v, req.body);
    res.json({ ok: true });
  });

  router.get('/app/wash-orders', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const list: WashOrder[] = state.tickets
      .filter((t) => t.tenantId === s.tenantId && t.stationId === s.stationId)
      .map((t) => ({
        id: t.id, orderNumber: t.ticketNumber, customerName: t.clientName, licensePlate: t.licensePlate,
        vehicleModel: t.vehicleModel, category: t.category, serviceId: t.packageId, serviceName: t.packageName,
        basePriceFCFA: t.basePriceFCFA, optionsPriceFCFA: t.optionsPriceFCFA, discountFCFA: t.discountFCFA,
        totalFCFA: t.totalFCFA, status: t.status, bayId: t.bayId, washerId: t.washerId, createdAt: t.createdAt,
      }));
    res.json(list);
  });
  router.post('/app/wash-orders', handleCreateOrder);
  router.patch('/app/wash-orders/:orderId/status', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const ticket = state.tickets.find((t) => t.id === req.params.orderId && t.tenantId === s.tenantId);
    if (ticket) {
      const next: WashOrderStatus = req.body?.status;
      ticket.status = next === 'EN_COURS' ? 'EN_LAVAGE' : next === 'TERMINE' ? 'PRET_A_ENCAISSER' : next;
      if (req.body?.washerId) ticket.washerId = req.body.washerId;
    }
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.get('/app/subscription', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const tenant = state.tenants.find((t) => t.id === s.tenantId) ?? state.tenants[0]!;
    const info: SubscriptionInfo = {
      id: `sub_${tenant.id}`, tenantId: tenant.id, planCode: tenant.planCode, status: tenant.status,
      startsAt: tenant.createdAt, endsAt: tenant.subscriptionEndsAt, updatedAt: tenant.createdAt,
    };
    res.json(info);
  });
  router.post('/app/subscription/request-change', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const tenant = state.tenants.find((t) => t.id === s.tenantId) ?? state.tenants[0]!;
    const planCode = (req.body?.planCode ?? tenant.planCode) as PlanCode;
    const plan = state.plans.find((p) => p.code === planCode);
    const item: SubscriptionRequest = {
      id: ctx.uid('subreq'), tenantId: tenant.id, tenantName: tenant.name, planCode,
      amountFCFA: plan?.monthlyPriceFCFA ?? 75000, periodLabel: 'Mensuel', reference: `REQ-${Date.now().toString().slice(-6)}`,
      status: 'PENDING', requestedBy: s.actorEmail, createdAt: new Date().toISOString(),
    };
    subscriptionRequests.unshift(item);
    res.status(201).json({ subscriptionRequest: item });
  });
  router.delete('/app/subscription/requests/:requestId', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const idx = subscriptionRequests.findIndex((r) => r.id === req.params.requestId && r.tenantId === s.tenantId);
    if (idx !== -1) subscriptionRequests.splice(idx, 1);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.get('/app/support', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const filtered = supportTickets.filter((t) => t.createdBy === s.actorEmail || s.actorRole === 'SUPERADMIN');
    res.json({ tickets: filtered, total: filtered.length });
  });
  router.post('/app/support', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const nowIso = new Date().toISOString();
    const ticket: SupportTicket = {
      id: ctx.uid('sup'), subject: String(req.body?.title ?? req.body?.subject ?? 'Demande support'),
      description: String(req.body?.description ?? ''), category: String(req.body?.category ?? 'TECHNIQUE'),
      priority: String(req.body?.priority ?? 'NORMALE'), status: 'OPEN', createdBy: s.actorEmail, createdAt: nowIso, updatedAt: nowIso,
    };
    supportTickets.unshift(ticket);
    res.status(201).json(ticket);
  });

  router.get('/app/super-admin/overview', (_req, res) => {
    const overview: SuperAdminOverview = {
      plans: state.plans,
      tenants: state.tenants.map((t) => ({
        ...t,
        stationCount: state.stations.filter((st) => st.tenantId === t.id).length,
        monthlyCashCollectedFCFA: state.cashLedger.filter((l) => l.tenantId === t.id && l.entryType === 'PAYMENT_IN').reduce((sum, l) => sum + l.amountFCFA, 0),
        totalTicketsCount: state.tickets.filter((tk) => tk.tenantId === t.id).length,
      })),
      stations: state.stations, subscriptionPayments: state.subscriptionPayments, auditLogs: state.auditLogs,
    };
    res.json(overview);
  });
  router.get('/app/super-admin/tenants', (_req, res) => {
    const tenants: SuperAdminTenant[] = state.tenants.map((t) => ({
      id: t.id, name: t.name, slug: t.slug, planCode: t.planCode, status: t.status, ownerEmail: t.ownerEmail, createdAt: t.createdAt,
      stationCount: state.stations.filter((st) => st.tenantId === t.id).length,
      monthlyCashCollectedFCFA: state.cashLedger.filter((l) => l.tenantId === t.id && l.entryType === 'PAYMENT_IN').reduce((sum, l) => sum + l.amountFCFA, 0),
      totalTicketsCount: state.tickets.filter((tk) => tk.tenantId === t.id).length,
    }));
    res.json({ tenants, total: tenants.length });
  });
  router.patch('/app/super-admin/tenants/:tenantId/status', (req, res) => {
    const tenant = state.tenants.find((t) => t.id === req.params.tenantId);
    if (tenant && req.body?.status) tenant.status = req.body.status as TenantStatus;
    res.json({ ok: true });
  });
  router.get('/app/super-admin/plans', (_req, res) => res.json(state.plans as AdminPlan[]));
  router.post('/app/super-admin/plans', (req, res) => {
    const body = req.body as { code: PlanCode; name: string; monthlyPriceFCFA: number; entitlements: PlanEntitlements };
    const plan: SubscriptionPlanConfig = {
      code: body.code, name: body.name, description: '', monthlyPriceFCFA: body.monthlyPriceFCFA,
      entitlements: body.entitlements, updatedAt: new Date().toISOString(),
    };
    state.plans.push(plan);
    res.status(201).json({ ok: true, planId: plan.code });
  });
  router.patch('/app/super-admin/plans/:planId', (req, res) => {
    const plan = state.plans.find((p) => p.code === req.params.planId);
    if (plan) {
      if (typeof req.body?.name === 'string') plan.name = req.body.name;
      if (typeof req.body?.monthlyPriceFCFA === 'number') plan.monthlyPriceFCFA = req.body.monthlyPriceFCFA;
      if (req.body?.entitlements) plan.entitlements = { ...plan.entitlements, ...req.body.entitlements };
      plan.updatedAt = new Date().toISOString();
    }
    res.json({ ok: true });
  });
  router.get('/app/super-admin/subscription-requests', (_req, res) => res.json({ requests: subscriptionRequests, total: subscriptionRequests.length }));
  router.patch('/app/super-admin/subscription-requests/:requestId', (req, res) => {
    const r = subscriptionRequests.find((x) => x.id === req.params.requestId);
    if (r) {
      r.status = String(req.body?.status ?? 'APPROVED');
      r.reviewedAt = new Date().toISOString();
      if (r.status === 'APPROVED') {
        const tenant = state.tenants.find((t) => t.id === r.tenantId);
        if (tenant) tenant.planCode = r.planCode;
      }
    }
    res.json({ ok: true });
  });
}
