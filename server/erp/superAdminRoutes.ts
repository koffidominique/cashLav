import type { Router } from 'express';
import type { AdminPlan, PlanCode, PlanEntitlements, SubscriptionPlanConfig, SuperAdminOverview, SuperAdminTenant, TenantStatus } from '../../src/types/erp.ts';
import type { ErpRuntimeContext } from './types.ts';

export function registerSuperAdminRoutes(router: Router, ctx: ErpRuntimeContext): void {
  const { state, subscriptionRequests } = ctx;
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
