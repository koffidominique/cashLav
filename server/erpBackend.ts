import type { Request, Response, Router } from 'express';
import express from 'express';
import type {
  SubscriptionRequest,
  SupportTicket,
  WorkspaceSnapshot,
} from '../src/types/erp.ts';
import { registerAuthAndSseRoutes } from './erp/authSseRoutes.ts';
import { registerCashRoutes } from './erp/cashRoutes.ts';
import { registerCatalogSupportAndAdminRoutes } from './erp/catalogSupportAdminRoutes.ts';
import { registerInventoryAndPlanningRoutes } from './erp/inventoryPlanningRoutes.ts';
import { registerOperationsRoutes } from './erp/operationsRoutes.ts';
import { createSeedState } from './erp/seedData.ts';
import { DEFAULT_ROLES, DEFAULT_SMS_TEMPLATE, todayISO, uid } from './erp/seedDefaults.ts';
import { registerSettingsAndRbacRoutes } from './erp/settingsRbacRoutes.ts';
import type { ErpRuntimeContext, SessionCtx, TokenSessionRecord } from './erp/types.ts';

export function createErpRouter(): Router {
  const router = express.Router();
  const seed = createSeedState();
  const { state, users } = seed;
  const tokens = new Map<string, TokenSessionRecord>();
  const sseClients = new Map<string, Set<Response>>();

  function broadcastTenantEvent(tenantId: string): void {
    const clients = sseClients.get(tenantId);
    if (!clients) return;
    for (const res of clients) {
      res.write('event: workspace\ndata: {}\n\n');
      res.write('event: analytics\ndata: {}\n\n');
    }
  }

  function resolveSessionFromRequest(req: Request): SessionCtx {
    const authHeader = req.headers.authorization;
    const bearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const tokenRec = bearer ? tokens.get(bearer) : undefined;
    const user = tokenRec ? users.get(tokenRec.userId) : undefined;
    if (!user) throw new Error('Session non authentifiée');

    const headerTenant = typeof req.headers['x-tenant-id'] === 'string' ? req.headers['x-tenant-id'].trim() : '';
    const headerStation = typeof req.headers['x-station-id'] === 'string' ? req.headers['x-station-id'].trim() : '';
    const queryStation = typeof req.query.stationId === 'string' ? req.query.stationId.trim() : '';

    const tenantId = user.role === 'SUPERADMIN' && headerTenant ? headerTenant : user.tenantId;

    const tenantStations = state.stations.filter((s) => s.tenantId === tenantId);
    const candidateStation = queryStation || headerStation || user.stationId || '';
    const activeStation = tenantStations.find((s) => s.id === candidateStation) ?? tenantStations[0];

    return {
      tenantId,
      stationId: activeStation?.id ?? '',
      actorRole: user.role,
      actorEmail: user.email,
      userId: user.id,
    };
  }

  function buildWorkspace(tenantId: string, preferredStationId?: string): WorkspaceSnapshot {
    const tenant = state.tenants.find((t) => t.id === tenantId) ?? state.tenants[0]!;
    const plan = state.plans.find((p) => p.code === tenant.planCode) ?? state.plans[0]!;
    const tenantStations = state.stations.filter((s) => s.tenantId === tenant.id);
    const activeStation = tenantStations.find((s) => s.id === preferredStationId) ?? tenantStations[0];
    const activeStationId = activeStation?.id ?? '';

    let smsConfig = state.smsConfigs.find((c) => c.tenantId === tenant.id);
    if (!smsConfig) {
      smsConfig = {
        tenantId: tenant.id, enabled: true, provider: 'ORANGE_CI_SMS', senderId: 'IVOIREWASH',
        templateText: DEFAULT_SMS_TEMPLATE, costPerSmsFCFA: 25, simulateFailureRatePercent: 0,
        updatedAt: new Date().toISOString(),
      };
      state.smsConfigs.push(smsConfig);
    }

    return {
      tenant, plan, stations: tenantStations, activeStationId,
      bays: state.bays.filter((b) => b.tenantId === tenant.id && b.stationId === activeStationId),
      packages: state.packages,
      options: state.options,
      washers: state.washers.filter((w) => w.tenantId === tenant.id && w.stationId === activeStationId),
      tickets: state.tickets.filter((t) => t.tenantId === tenant.id && t.stationId === activeStationId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      cashSessions: state.cashSessions.filter((c) => c.tenantId === tenant.id && c.stationId === activeStationId).sort((a, b) => b.openedAt.localeCompare(a.openedAt)),
      cashLedger: state.cashLedger.filter((l) => l.tenantId === tenant.id && l.stationId === activeStationId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      inventory: state.inventory.filter((i) => i.tenantId === tenant.id && i.stationId === activeStationId),
      customers: state.customers.filter((c) => c.tenantId === tenant.id),
      smsConfig,
      smsLogs: state.smsLogs.filter((l) => l.tenantId === tenant.id && l.stationId === activeStationId).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
      weeklyShifts: state.weeklyShifts.filter((s) => s.tenantId === tenant.id && s.stationId === activeStationId),
      leaveRequests: state.leaveRequests.filter((l) => l.tenantId === tenant.id && l.stationId === activeStationId),
    };
  }

  const ctx: ErpRuntimeContext = {
    state,
    users,
    tokens,
    pendingUsers: new Map(),
    memberOverrides: new Map(),
    roles: [...DEFAULT_ROLES],
    vehicleCategories: seed.vehicleCategories,
    catalogServices: seed.catalogServices,
    crmCustomers: seed.crmCustomers,
    crmVehicles: seed.crmVehicles,
    subscriptionRequests: [] as SubscriptionRequest[],
    supportTickets: [] as SupportTicket[],
    ticketInventoryDeducted: new Set<string>(),
    ticketSmsSent: new Set<string>(['tkt_coc_4']),
    uid,
    todayISO,
    resolveSessionFromRequest,
    buildWorkspace,
    broadcastTenantEvent,
    appendAudit: (tenantId, stationId, actorEmail, actorRole, action, details) => {
      state.auditLogs.unshift({ id: uid('aud'), tenantId, stationId, actorEmail, actorRole, action, details, createdAt: new Date().toISOString() });
    },
    checkIdempotency: (key) => (key ? state.idempotencyCache[key]?.response ?? null : null),
    saveIdempotency: (key, endpoint, response) => {
      if (key) state.idempotencyCache[key] = { endpoint, createdAt: new Date().toISOString(), response };
    },
  };

  // The in-memory ERP is a development demo, not an authorization substitute for Fastify.
  router.use((req, res, next) => {
    const path = req.path.toLowerCase().replace(/\/$/, '') || '/';
    const publicRoutes = new Set([
      'GET /health', 'GET /auth/config', 'POST /auth/login', 'POST /auth/signup',
      'POST /auth/onboarding', 'POST /auth/refresh', 'POST /auth/recover',
    ]);
    if (publicRoutes.has(`${req.method} ${path}`)) return next();
    const header = req.headers.authorization;
    const token = path === '/events' && typeof req.query.access_token === 'string'
      ? req.query.access_token : typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    const record = tokens.get(token);
    const user = record && record.expiresAt > Date.now() / 1000 ? users.get(record.userId) : undefined;
    if (!user || user.status !== 'ACTIVE') return res.status(401).json({ error: 'Session expirée ou invalide' });
    if ((path === '/app/super-admin' || path.startsWith('/app/super-admin/')) && user.role !== 'SUPERADMIN') {
      return res.status(403).json({ error: 'Accès interdit' });
    }
    const tenant = req.headers['x-tenant-id'];
    if (user.role !== 'SUPERADMIN' && typeof tenant === 'string' && tenant !== user.tenantId) {
      return res.status(403).json({ error: 'Accès interdit' });
    }
    return next();
  });

  registerAuthAndSseRoutes(router, ctx, sseClients);
  registerOperationsRoutes(router, ctx);
  registerCashRoutes(router, ctx);
  registerInventoryAndPlanningRoutes(router, ctx);
  registerSettingsAndRbacRoutes(router, ctx);
  registerCatalogSupportAndAdminRoutes(router, ctx);

  return router;
}
