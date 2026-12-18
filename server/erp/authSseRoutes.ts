import crypto from 'node:crypto';
import type { Response, Router } from 'express';
import { createDefaultInventory } from './seedDefaults.ts';
import type { AuthUserRecord, ErpRuntimeContext, TokenSessionRecord } from './types.ts';

export function registerAuthAndSseRoutes(
  router: Router,
  ctx: ErpRuntimeContext,
  sseClients: Map<string, Set<Response>>,
): void {
  const { state, users, tokens, pendingUsers } = ctx;

  function issueTokens(userId: string) {
    const accessToken = `wp_tok_${crypto.randomUUID()}`;
    const refreshToken = `wp_ref_${crypto.randomUUID()}`;
    const expiresAt = Math.floor(Date.now() / 1000) + 24 * 3600;
    tokens.set(accessToken, { accessToken, refreshToken, userId, expiresAt });
    return { accessToken, refreshToken, expiresAt };
  }

  function findTokenByRefresh(refreshToken: string): TokenSessionRecord | undefined {
    for (const rec of tokens.values()) {
      if (rec.refreshToken === refreshToken) return rec;
    }
    return undefined;
  }

  function serializeSession(issued: { accessToken: string; refreshToken: string; expiresAt: number }, user: AuthUserRecord) {
    return {
      session: {
        accessToken: issued.accessToken,
        refreshToken: issued.refreshToken,
        expiresAt: issued.expiresAt,
        email: user.email,
        userId: user.id,
        tenantId: user.tenantId,
        stationId: user.stationId,
        actorRole: user.role,
      },
    };
  }

  router.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'washpilot-erp', mode: 'in-memory' });
  });

  router.get('/auth/config', (_req, res) => {
    res.json({ configured: true, emailActionsReady: true, signupReady: true });
  });

  router.post('/auth/login', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const user = Array.from(users.values()).find((u) => u.email.toLowerCase() === email);
    if (!user || user.password !== password) {
      res.status(401).json({ error: 'Identifiants invalides. Essayez owner@ivoirewash.ci / demo123 ou créez un compte.' });
      return;
    }
    res.json(serializeSession(issueTokens(user.id), user));
  });

  router.post('/auth/signup', (req, res) => {
    const email = String(req.body?.email ?? '').trim().toLowerCase();
    const password = String(req.body?.password ?? '');
    const fullName = String(req.body?.fullName ?? '').trim();
    if (!email || password.length < 5) {
      res.status(400).json({ error: 'E-mail valide et mot de passe (5+ caractères) requis.' });
      return;
    }
    if (Array.from(users.values()).some((u) => u.email.toLowerCase() === email)) {
      res.status(409).json({ error: 'Un compte existe déjà avec cette adresse e-mail.' });
      return;
    }
    const userId = ctx.uid('usr');
    const accessToken = `wp_pending_${crypto.randomUUID()}`;
    const refreshToken = `wp_pendref_${crypto.randomUUID()}`;
    pendingUsers.set(accessToken, { email, password, fullName: fullName || email, userId });
    res.json({ message: 'Compte créé. Complétez les informations de votre entreprise.', pendingEmailConfirmation: false, accessToken, refreshToken });
  });

  router.post('/auth/onboarding', (req, res) => {
    const accessToken = String(req.body?.accessToken ?? '');
    const pending = pendingUsers.get(accessToken);
    if (!pending) {
      res.status(401).json({ error: 'Inscription expirée ou invalide' });
      return;
    }
    const companyName = String(req.body?.companyName ?? '').trim() || 'Ma Station Lavage';
    const stationName = String(req.body?.stationName ?? '').trim() || 'Station Principale';
    const commune = String(req.body?.commune ?? '').trim() || 'Abidjan';
    const stationPhone = typeof req.body?.stationPhone === 'string' ? req.body.stationPhone.trim() : undefined;
    const userId = pending?.userId ?? ctx.uid('usr');
    const email = pending?.email ?? `owner-${Date.now()}@ivoirewash.ci`;
    const password = pending?.password ?? 'demo123';
    const fullName = String(req.body?.fullName ?? '').trim() || pending?.fullName || 'Administrateur';
    if (pending) pendingUsers.delete(accessToken);

    const tenantId = ctx.uid('ten');
    const stationId = ctx.uid('sta');
    const nowIso = new Date().toISOString();

    state.tenants.push({
      id: tenantId, name: companyName, slug: companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
      planCode: 'PRO', status: 'ACTIVE', ownerEmail: email,
      subscriptionEndsAt: new Date(Date.now() + 30 * 86400_000).toISOString(), createdAt: nowIso,
    });
    state.stations.push({
      id: stationId, tenantId, code: `${commune.slice(0, 3).toUpperCase()}-01`, name: stationName, commune,
      phone: stationPhone, receiptFooter: `Merci de votre visite — ${stationName}`,
      defaultOpeningFloatFCFA: 50000, isActive: true, createdAt: nowIso,
    });
    state.bays.push(
      { id: ctx.uid('bay'), tenantId, stationId, name: 'Baie 1 · Lavage', bayType: 'STANDARD', status: 'LIBRE' },
      { id: ctx.uid('bay'), tenantId, stationId, name: 'Baie 2 · VIP', bayType: 'VIP', status: 'LIBRE' },
      { id: ctx.uid('bay'), tenantId, stationId, name: 'Baie 3 · Finition', bayType: 'FINITION', status: 'LIBRE' },
    );
    state.washers.push(
      { id: ctx.uid('wsh'), tenantId, stationId, fullName: 'Koffi Yao', phone: '+225 07 00 11 22 33', specialty: 'Complet & Finition', status: 'DISPONIBLE', teamRole: 'CHEF_EQUIPE', rotationGroup: 'EQUIPE_A' },
      { id: ctx.uid('wsh'), tenantId, stationId, fullName: 'Issa Diallo', phone: '+225 05 00 22 33 44', specialty: 'Express & Jantes', status: 'DISPONIBLE', teamRole: 'LAVEUR', rotationGroup: 'EQUIPE_B' },
    );
    state.inventory.push(...createDefaultInventory(tenantId, stationId));

    const user: AuthUserRecord = { id: userId, email, password, fullName, tenantId, stationId, role: 'OWNER', status: 'ACTIVE', createdAt: nowIso };
    users.set(user.id, user);
    res.json(serializeSession(issueTokens(user.id), user));
  });

  router.get('/auth/session', (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const rec = bearer ? tokens.get(bearer) : undefined;
    const user = rec ? users.get(rec.userId) : undefined;
    if (!rec || !user) {
      res.status(401).json({ error: 'Session expirée ou invalide' });
      return;
    }
    res.json(serializeSession(rec, user));
  });

  router.post('/auth/refresh', (req, res) => {
    const oldRec = findTokenByRefresh(String(req.body?.refreshToken ?? ''));
    const user = oldRec ? users.get(oldRec.userId) : undefined;
    if (!oldRec || !user) {
      res.status(401).json({ error: 'Jeton de rafraîchissement invalide' });
      return;
    }
    tokens.delete(oldRec.accessToken);
    res.json(serializeSession(issueTokens(user.id), user));
  });

  router.post('/auth/recover', (_req, res) => {
    res.json({ message: 'Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.' });
  });

  router.post('/auth/password', (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const rec = bearer ? tokens.get(bearer) : undefined;
    const user = rec ? users.get(rec.userId) : undefined;
    const newPassword = String(req.body?.password ?? '');
    if (user && newPassword.length >= 5) user.password = newPassword;
    res.json({ success: true });
  });

  router.post('/auth/logout', (req, res) => {
    const authHeader = req.headers.authorization;
    const bearer = typeof authHeader === 'string' && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (bearer) tokens.delete(bearer);
    res.json({ success: true });
  });

  router.get('/events', (req, res) => {
    const token = typeof req.query.access_token === 'string' ? req.query.access_token : '';
    const rec = token ? tokens.get(token) : undefined;
    const user = rec ? users.get(rec.userId) : undefined;
    const tenantId = user?.tenantId ?? state.tenants[0]?.id ?? 'ten_ivoirewash';

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write('retry: 5000\n\n');

    let set = sseClients.get(tenantId);
    if (!set) {
      set = new Set();
      sseClients.set(tenantId, set);
    }
    set.add(res);
    const timer = setInterval(() => res.write(': heartbeat\n\n'), 15_000);
    req.on('close', () => {
      clearInterval(timer);
      set?.delete(res);
    });
  });
}
