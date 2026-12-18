import type { Router } from 'express';
import type {
  Member,
  MemberPermission,
  Role,
  SmsGatewayConfig,
  SmsGatewayProvider,
  UserRole,
  VehicleCategory,
} from '../../src/types/erp.ts';
import { triggerSms } from './helpers.ts';
import { ALL_PERMISSIONS, createDefaultInventory } from './seedDefaults.ts';
import type { ErpRuntimeContext } from './types.ts';

export function registerSettingsAndRbacRoutes(router: Router, ctx: ErpRuntimeContext): void {
  const { state, users, memberOverrides, roles } = ctx;

  router.post('/app/stations', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as { name: string; commune: string; code?: string };
    if (!body.name?.trim() || !body.commune?.trim()) {
      res.status(400).json({ error: 'Nom et commune obligatoires.' });
      return;
    }
    const stationId = ctx.uid('sta');
    state.stations.push({
      id: stationId, tenantId: s.tenantId,
      code: body.code?.trim() || `${body.commune.slice(0, 3).toUpperCase()}-0${state.stations.length + 1}`,
      name: body.name.trim(), commune: body.commune.trim(), defaultOpeningFloatFCFA: 50000,
      isActive: true, createdAt: new Date().toISOString(),
    });
    state.bays.push(
      { id: ctx.uid('bay'), tenantId: s.tenantId, stationId, name: 'Baie 1', bayType: 'STANDARD', status: 'LIBRE' },
      { id: ctx.uid('bay'), tenantId: s.tenantId, stationId, name: 'Baie 2', bayType: 'VIP', status: 'LIBRE' },
    );
    state.inventory.push(...createDefaultInventory(s.tenantId, stationId));
    ctx.broadcastTenantEvent(s.tenantId);
    res.status(201).json({ workspace: ctx.buildWorkspace(s.tenantId, stationId) });
  });

  router.patch('/app/settings/company', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const tenant = state.tenants.find((t) => t.id === s.tenantId);
    const station = state.stations.find((st) => st.id === s.stationId);
    const body = req.body as Record<string, unknown>;
    if (tenant) {
      if (typeof body.tenantName === 'string' && body.tenantName.trim()) tenant.name = body.tenantName.trim();
      if (typeof body.ownerEmail === 'string' && body.ownerEmail.trim()) tenant.ownerEmail = body.ownerEmail.trim();
      if (typeof body.appName === 'string') tenant.appName = body.appName.trim() || undefined;
      if (typeof body.appLogo === 'string') tenant.appLogo = body.appLogo || undefined;
    }
    if (station) {
      if (typeof body.stationName === 'string' && body.stationName.trim()) station.name = body.stationName.trim();
      if (typeof body.stationCode === 'string' && body.stationCode.trim()) station.code = body.stationCode.trim();
      if (typeof body.commune === 'string' && body.commune.trim()) station.commune = body.commune.trim();
      if (typeof body.phone === 'string') station.phone = body.phone.trim();
      if (typeof body.receiptFooter === 'string') station.receiptFooter = body.receiptFooter.trim();
      if (typeof body.defaultOpeningFloatFCFA === 'number') station.defaultOpeningFloatFCFA = body.defaultOpeningFloatFCFA;
    }
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.post('/app/settings/bays', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as { name: string; bayType: string };
    state.bays.push({
      id: ctx.uid('bay'), tenantId: s.tenantId, stationId: s.stationId,
      name: body.name.trim(), bayType: body.bayType || 'STANDARD', status: 'LIBRE',
    });
    ctx.broadcastTenantEvent(s.tenantId);
    res.status(201).json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.patch('/app/settings/bays/:bayId', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const bay = state.bays.find((b) => b.id === req.params.bayId && b.tenantId === s.tenantId);
    if (!bay) { res.status(404).json({ error: 'Baie introuvable' }); return; }
    if (typeof req.body?.name === 'string') bay.name = req.body.name.trim();
    if (typeof req.body?.bayType === 'string') bay.bayType = req.body.bayType;
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.put('/app/settings/tariffs', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as {
      packages?: Array<{ id: string; durationMinutes: number; commissionRatePercent: number; pricesFCFA: Record<VehicleCategory, number> }>;
      options?: Array<{ id: string; priceFCFA: number }>;
    };
    for (const p of body.packages ?? []) {
      const target = state.packages.find((x) => x.id === p.id);
      if (target) {
        target.durationMinutes = p.durationMinutes;
        target.commissionRatePercent = p.commissionRatePercent;
        target.pricesFCFA = { ...p.pricesFCFA };
      }
    }
    for (const o of body.options ?? []) {
      const target = state.options.find((x) => x.id === o.id);
      if (target) target.priceFCFA = o.priceFCFA;
    }
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.put('/app/sms/config', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const cfg = state.smsConfigs.find((c) => c.tenantId === s.tenantId);
    if (!cfg) { res.status(503).json({ error: 'Passerelle SMS absente pour ce tenant.' }); return; }
    const body = req.body as Partial<SmsGatewayConfig>;
    if (typeof body.enabled === 'boolean') cfg.enabled = body.enabled;
    if (body.provider) cfg.provider = body.provider as SmsGatewayProvider;
    if (typeof body.senderId === 'string') cfg.senderId = body.senderId.trim();
    if (typeof body.templateText === 'string') cfg.templateText = body.templateText;
    if (typeof body.costPerSmsFCFA === 'number') cfg.costPerSmsFCFA = body.costPerSmsFCFA;
    if (typeof body.simulateFailureRatePercent === 'number') cfg.simulateFailureRatePercent = body.simulateFailureRatePercent;
    cfg.updatedAt = new Date().toISOString();
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId) });
  });

  router.post('/app/sms/send', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const body = req.body as {
      ticketId?: string; recipientPhone?: string; clientName?: string;
      customMessage?: string; triggerType?: 'MANUAL_RESEND' | 'GATEWAY_TEST';
    };
    const ticket = body.ticketId ? state.tickets.find((t) => t.id === body.ticketId) : undefined;
    const smsLog = triggerSms(ctx, s.tenantId, s.stationId, s.actorEmail, body.triggerType ?? 'MANUAL_RESEND', {
      ticket, recipientPhone: body.recipientPhone, clientName: body.clientName, customMessage: body.customMessage,
    });
    ctx.broadcastTenantEvent(s.tenantId);
    res.json({ workspace: ctx.buildWorkspace(s.tenantId, s.stationId), smsLog });
  });

  router.get('/app/members', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const list: Member[] = Array.from(users.values())
      .filter((u) => u.tenantId === s.tenantId)
      .map((u) => ({ id: u.id, userId: u.id, email: u.email, fullName: u.fullName, role: u.role, status: u.status, createdAt: u.createdAt }));
    res.json(list);
  });

  router.post('/app/members', (req, res) => {
    const s = ctx.resolveSessionFromRequest(req);
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const role = (req.body?.role ?? 'CASHIER') as UserRole;
    if (!email) { res.status(400).json({ error: 'E-mail obligatoire' }); return; }
    const id = ctx.uid('usr');
    users.set(id, {
      id, email, password: 'demo123', fullName: email.split('@')[0] || 'Membre',
      tenantId: s.tenantId, stationId: s.stationId, role, status: req.body?.status ?? 'ACTIVE',
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ ok: true, memberId: id, email });
  });

  router.patch('/app/members/:id', (req, res) => {
    const u = users.get(req.params.id);
    if (u) {
      if (req.body?.role) u.role = req.body.role as UserRole;
      if (req.body?.status) u.status = String(req.body.status);
    }
    res.json({ ok: true });
  });

  router.get('/app/members/:id/permissions', (req, res) => {
    const overrides = memberOverrides.get(req.params.id) ?? {};
    const list: MemberPermission[] = ALL_PERMISSIONS.map((p) => ({ slug: p.slug, allowed: overrides[p.slug] ?? true }));
    res.json(list);
  });

  router.put('/app/members/:id/permissions', (req, res) => {
    const prev = memberOverrides.get(req.params.id) ?? {};
    memberOverrides.set(req.params.id, { ...prev, ...(req.body?.permissions ?? {}) });
    res.json({ ok: true });
  });

  router.get('/app/permissions', (_req, res) => res.json(ALL_PERMISSIONS));
  router.get('/app/roles', (_req, res) => res.json(roles));

  router.post('/app/roles', (req, res) => {
    const role: Role = {
      id: ctx.uid('role'), name: String(req.body?.name ?? 'Rôle'),
      slug: String(req.body?.slug ?? 'CUSTOM'), isSystem: false,
      description: String(req.body?.description ?? ''), createdAt: new Date().toISOString(),
    };
    roles.push(role);
    res.status(201).json({ ok: true, roleId: role.id });
  });
}
