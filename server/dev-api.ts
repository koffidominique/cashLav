/**
 * Serveur API de démonstration WashPilot (Node/tsx).
 *
 * Implémente fidèlement le contrat HTTP `/api/v1/*` du backend Go
 * (backend-go/internal/handlers) sur l'état ERP de démonstration persistant
 * de `src/server/store.ts`, afin d'exécuter le projet intégralement dans les
 * environnements où le backend Go et Supabase ne sont pas joignables.
 *
 * Lancement :  npm run demo:api   (port 8080, proxy Vite `/api` → 127.0.0.1:8080)
 * Données :    .data/washflow-v2-state.json  (+ .data/washflow-demo-extras.json)
 * Réinitialisation : POST /api/v1/app/reset-demo
 */
import http from 'node:http';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  appendAuditLog,
  assertTenantActive,
  canTransitionTicket,
  computeCashClosuresHistory,
  createInitialState,
  getTenantAndPlan,
  loadERPState,
  nextTicketNumber,
  recalculateSessionFromLedger,
  saveERPState,
  updatePlanEntitlements,
} from '../src/server/store.ts';
import {
  createDefaultSmsConfig,
  renderVehicleReadySms,
  simulateIvorianSmsDispatch,
} from '../src/server/smsGateway.ts';
import {
  applyLeaveToWeeklyShifts,
  generateWeeklyRotationForStation,
  getMondayISO,
  getShiftDefaultWindow,
  isValidISODate,
} from '../src/server/planning.ts';
import { computeAnalyticsOverview } from '../src/server/analytics.ts';
import type {
  AttendanceState,
  BayStatus,
  BusinessVehicleCategory,
  CashLedgerEntry,
  CashSession,
  Customer,
  ERPState,
  InventoryConsumption,
  InventoryItem,
  Member,
  MemberPermission,
  Permission,
  PlanCode,
  Role,
  Service,
  ShiftType,
  SmsMessageLog,
  StaffLeaveRequest,
  SubscriptionPlanConfig,
  SubscriptionRequest,
  SupportTicket,
  Tenant,
  UserRole,
  Vehicle,
  VehicleCategory,
  WashBay,
  WashOrder,
  Washer,
  WashTicket,
  WeeklyShiftAssignment,
  WorkspaceSnapshot,
} from '../src/types/erp.ts';

// ---------------------------------------------------------------------------
// État applicatif
// ---------------------------------------------------------------------------
let state: ERPState = loadERPState(true);

interface DemoExtras {
  members: Member[];
  roles: Role[];
  permissions: Permission[];
  memberPermissions: Record<string, MemberPermission[]>;
  vehicleCategories: BusinessVehicleCategory[];
  services: Service[];
  crmCustomers: Customer[];
  crmVehicles: Vehicle[];
  washOrders: WashOrder[];
  supportTickets: SupportTicket[];
  subscriptionRequests: SubscriptionRequest[];
  subscriptions: Array<{
    id: string;
    tenantId: string;
    planCode: PlanCode;
    status: string;
    startsAt: string;
    endsAt: string;
    updatedAt: string;
  }>;
}

const EXTRAS_FILE = path.resolve(
  process.cwd(),
  process.env.DEMO_EXTRAS_FILE || '.data/washflow-demo-extras.json'
);

const PERMISSION_CATALOG: Permission[] = [
  { id: 'perm-cash-open', slug: 'cash.open', name: 'Ouvrir la caisse', description: 'Ouverture de session de caisse', category: 'Caisse' },
  { id: 'perm-cash-payment', slug: 'cash.payment', name: 'Encaisser', description: 'Enregistrer les paiements espèces', category: 'Caisse' },
  { id: 'perm-cash-refund', slug: 'cash.refund', name: 'Rembourser', description: 'Remboursements compensatoires', category: 'Caisse' },
  { id: 'perm-cash-expense', slug: 'cash.expense', name: 'Sorties de caisse', description: 'Dépenses et avances', category: 'Caisse' },
  { id: 'perm-cash-close', slug: 'cash.close', name: 'Clôturer la caisse', description: 'Clôture et comptage', category: 'Caisse' },
  { id: 'perm-order-create', slug: 'order.create', name: 'Créer une commande', description: 'Nouveau ticket de lavage', category: 'Commandes' },
  { id: 'perm-order-status', slug: 'order.status', name: 'Changer un statut', description: 'Avancement des tickets', category: 'Commandes' },
  { id: 'perm-washer-manage', slug: 'washer.manage', name: 'Gérer les laveurs', description: 'Équipe et statuts', category: 'Équipe' },
  { id: 'perm-inventory-manage', slug: 'inventory.manage', name: 'Gérer les stocks', description: 'Réapprovisionnements et seuils', category: 'Stocks' },
  { id: 'perm-settings-manage', slug: 'settings.manage', name: 'Paramètres', description: 'Entreprise, baies, tarifs', category: 'Paramètres' },
  { id: 'perm-planning-manage', slug: 'planning.manage', name: 'Planning', description: 'Rotations, congés, pointages', category: 'Planning' },
  { id: 'perm-members-manage', slug: 'members.manage', name: 'Membres & rôles', description: 'RBAC de l’organisation', category: 'Équipe' },
  { id: 'perm-sms-manage', slug: 'sms.manage', name: 'Passerelle SMS', description: 'Configuration et envois', category: 'SMS' },
  { id: 'perm-catalog-manage', slug: 'catalog.manage', name: 'Catalogue', description: 'Catégories et prestations', category: 'Catalogue' },
];

function defaultExtras(): DemoExtras {
  const nowIso = new Date().toISOString();
  return {
    members: [
      { id: 'mb-gerant', userId: 'usr-gerant', email: 'gerant@lagunesclean.ci', fullName: 'Gérant Lagunes Clean', role: 'TENANT_ADMIN', status: 'ACTIF', createdAt: nowIso },
      { id: 'mb-manager', userId: 'usr-manager', email: 'manager@lagunesclean.ci', fullName: 'Manager Cocody', role: 'STATION_MANAGER', status: 'ACTIF', createdAt: nowIso },
      { id: 'mb-caisse', userId: 'usr-caisse', email: 'caisse@lagunesclean.ci', fullName: 'Caissier Comptoir', role: 'CASHIER', status: 'ACTIF', createdAt: nowIso },
      { id: 'mb-direction', userId: 'usr-direction', email: 'direction@lagunesclean.ci', fullName: 'Direction Lagunes Clean', role: 'OWNER', status: 'ACTIF', createdAt: nowIso },
    ],
    roles: [
      { id: 'role-admin', name: 'Administrateur', slug: 'administrateur', isSystem: true, description: 'Accès complet à l’organisation', createdAt: nowIso },
      { id: 'role-manager', name: 'Manager Station', slug: 'manager-station', isSystem: true, description: 'Pilotage d’une station', createdAt: nowIso },
      { id: 'role-caissier', name: 'Caissier', slug: 'caissier', isSystem: true, description: 'Encaissement et tickets', createdAt: nowIso },
    ],
    permissions: PERMISSION_CATALOG,
    memberPermissions: {},
    vehicleCategories: [
      { id: 'vc-berline', name: 'Berline', slug: 'berline', description: 'Voitures berlines et citadines', displayOrder: 1, isActive: true, createdAt: nowIso },
      { id: 'vc-suv', name: 'SUV / 4x4', slug: 'suv-4x4', description: 'SUV et véhicules 4x4', displayOrder: 2, isActive: true, createdAt: nowIso },
      { id: 'vc-pickup', name: 'Pick-up', slug: 'pickup', description: 'Pick-up et utilitaires', displayOrder: 3, isActive: true, createdAt: nowIso },
      { id: 'vc-moto', name: 'Moto', slug: 'moto', description: 'Motos et scooters', displayOrder: 4, isActive: true, createdAt: nowIso },
      { id: 'vc-minicar', name: 'Minicar', slug: 'minicar', description: 'Minibus et minicars', displayOrder: 5, isActive: true, createdAt: nowIso },
    ],
    services: [],
    crmCustomers: [],
    crmVehicles: [],
    washOrders: [],
    supportTickets: [
      {
        id: 'sup-seed-1',
        subject: 'Question sur la clôture de caisse',
        description: 'Comment corriger un écart de comptage après clôture ?',
        category: 'CAISSE',
        priority: 'NORMALE',
        status: 'OPEN',
        createdBy: 'gerant@lagunesclean.ci',
        createdAt: nowIso,
        updatedAt: nowIso,
      },
    ],
    subscriptionRequests: [],
    subscriptions: [],
  };
}

let extras: DemoExtras = (() => {
  try {
    if (fs.existsSync(EXTRAS_FILE)) {
      return { ...defaultExtras(), ...(JSON.parse(fs.readFileSync(EXTRAS_FILE, 'utf-8')) as Partial<DemoExtras>) };
    }
  } catch (err) {
    console.error('Erreur lecture extras démo:', err);
  }
  return defaultExtras();
})();

function persist(): void {
  saveERPState(state);
  try {
    fs.mkdirSync(path.dirname(EXTRAS_FILE), { recursive: true });
    fs.writeFileSync(EXTRAS_FILE, JSON.stringify(extras, null, 2), 'utf-8');
  } catch (err) {
    console.error('Erreur sauvegarde extras démo:', err);
  }
}

// ---------------------------------------------------------------------------
// Identités de démonstration (contrat Auth Supabase simulé)
// ---------------------------------------------------------------------------
interface DemoUser {
  fullName: string;
  role: UserRole;
  tenantId: string;
  stationId: string;
}

const DEMO_USERS: Record<string, DemoUser> = {
  'direction@lagunesclean.ci': { fullName: 'Direction Lagunes Clean', role: 'OWNER', tenantId: 'tenant-lagunes', stationId: 'st-cocody' },
  'gerant@lagunesclean.ci': { fullName: 'Gérant Lagunes Clean', role: 'TENANT_ADMIN', tenantId: 'tenant-lagunes', stationId: 'st-cocody' },
  'manager@lagunesclean.ci': { fullName: 'Manager Cocody', role: 'STATION_MANAGER', tenantId: 'tenant-lagunes', stationId: 'st-cocody' },
  'caisse@lagunesclean.ci': { fullName: 'Caissier Comptoir', role: 'CASHIER', tenantId: 'tenant-lagunes', stationId: 'st-cocody' },
  'superadmin@washflow.ci': { fullName: 'SuperAdmin WashPilot', role: 'SUPERADMIN', tenantId: '', stationId: '' },
  'gerant@baoulewash.ci': { fullName: 'Gérant Baôlé Wash', role: 'TENANT_ADMIN', tenantId: 'tenant-bouake', stationId: 'st-bouake-1' },
};

interface TokenInfo {
  email: string;
  role: UserRole;
  tenantId: string;
  stationId: string;
  expiresAt: number; // secondes
}

const tokens = new Map<string, TokenInfo>();

function issueSession(user: DemoUser, email: string) {
  const accessToken = `demo-access-${randomUUID()}`;
  const refreshToken = `demo-refresh-${randomUUID()}`;
  const expiresAt = Math.floor(Date.now() / 1000) + 60 * 60 * 8;
  tokens.set(accessToken, { email, role: user.role, tenantId: user.tenantId, stationId: user.stationId, expiresAt });
  tokens.set(refreshToken, { email, role: user.role, tenantId: user.tenantId, stationId: user.stationId, expiresAt });
  return {
    accessToken,
    refreshToken,
    expiresAt,
    email,
    tenantId: user.tenantId,
    stationId: user.stationId,
    actorRole: user.role,
    role: user.role,
  };
}

function resolveUser(email: string): DemoUser {
  const known = DEMO_USERS[email.toLowerCase()];
  if (known) return known;
  return { fullName: email.split('@')[0] || 'Utilisateur', role: 'TENANT_ADMIN', tenantId: 'tenant-lagunes', stationId: 'st-cocody' };
}

// ---------------------------------------------------------------------------
// HTTP : helpers
// ---------------------------------------------------------------------------
type Handler = (
  req: http.IncomingMessage,
  res: http.ServerResponse,
  params: Record<string, string>,
  body: any,
  ident: TokenInfo
) => void | Promise<void>;

interface RouteDef {
  method: string;
  pattern: RegExp;
  keys: string[];
  handler: Handler;
  open?: boolean; // pas d'authentification
}

const routes: RouteDef[] = [];

function route(method: string, urlPattern: string, handler: Handler, open = false): void {
  const keys: string[] = [];
  const pattern = new RegExp(
    '^' +
      urlPattern
        .split('/')
        .map((seg) => {
          if (seg.startsWith(':')) {
            keys.push(seg.slice(1));
            return '([^/]+)';
          }
          return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        })
        .join('/') +
      '$'
  );
  routes.push({ method, pattern, keys, handler, open });
}

function send(res: http.ServerResponse, status: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, x-tenant-id, x-station-id, x-actor-role, x-actor-email, Idempotency-Key',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function fail(res: http.ServerResponse, status: number, message: string): void {
  send(res, status, { error: message });
}

function readBody(req: http.IncomingMessage): Promise<any> {
  return new Promise((resolve) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      if (!raw.trim()) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch {
        resolve({});
      }
    });
    req.on('error', () => resolve({}));
  });
}

function identOf(req: http.IncomingMessage): TokenInfo | null {
  const header = req.headers.authorization;
  const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
  const info = token ? tokens.get(token) : null;
  if (!info) return null;
  if (info.expiresAt * 1000 < Date.now()) {
    tokens.delete(token);
    return null;
  }
  return info;
}

function uid(prefix: string): string {
  return `${prefix}-${randomUUID().slice(0, 8)}`;
}

// ---------------------------------------------------------------------------
// Snapshot d'espace de travail (contrat WorkspaceSnapshot)
// ---------------------------------------------------------------------------
function buildWorkspace(tenantId: string, stationId: string): WorkspaceSnapshot {
  const tenant: Tenant =
    state.tenants.find((t) => t.id === tenantId) ??
    ({
      id: tenantId,
      name: 'Entreprise démo',
      slug: 'demo',
      planCode: 'BUSINESS',
      status: 'ACTIVE',
      ownerEmail: '',
      subscriptionEndsAt: '',
      createdAt: new Date().toISOString(),
    } as Tenant);
  const plan: SubscriptionPlanConfig =
    state.plans.find((p) => p.code === tenant.planCode) ?? state.plans[state.plans.length - 1];
  const stations = state.stations.filter((s) => s.tenantId === tenantId);
  const activeStationId = stations.some((s) => s.id === stationId)
    ? stationId
    : stations[0]?.id ?? '';
  const isStation = (s: { stationId: string }) => s.stationId === activeStationId;
  return {
    tenant,
    plan,
    stations,
    activeStationId,
    bays: state.bays.filter(isStation),
    packages: state.packages,
    options: state.options,
    washers: state.washers.filter(isStation),
    tickets: state.tickets.filter(isStation),
    cashSessions: state.cashSessions.filter(isStation),
    cashLedger: state.cashLedger.filter(isStation),
    inventory: state.inventory.filter(isStation),
    customers: state.customers.filter((c) => c.tenantId === tenantId),
    smsConfig:
      state.smsConfigs.find((c) => c.tenantId === tenantId) ?? createDefaultSmsConfig(tenantId),
    smsLogs: state.smsLogs.filter(isStation),
    weeklyShifts: state.weeklyShifts.filter(isStation),
    leaveRequests: state.leaveRequests.filter(isStation),
  };
}

function replyWorkspace(res: http.ServerResponse, tenantId: string, stationId: string): void {
  send(res, 200, { workspace: buildWorkspace(tenantId, stationId) });
}

function tenantPlan(tenantId: string) {
  const info = getTenantAndPlan(state, tenantId);
  if (!info) throw new Error('Entreprise introuvable');
  return info;
}

function openSessionOf(stationId: string): CashSession | undefined {
  return state.cashSessions.find((s) => s.stationId === stationId && s.status === 'OUVERTE');
}

function ledgerEntry(
  ident: TokenInfo,
  stationId: string,
  sessionId: string,
  entryType: CashLedgerEntry['entryType'],
  direction: 'IN' | 'OUT',
  amountFCFA: number,
  reason: string,
  idempotencyKey: string,
  extra: Partial<CashLedgerEntry> = {}
): CashLedgerEntry {
  return {
    id: uid('led'),
    tenantId: ident.tenantId,
    stationId,
    sessionId,
    entryType,
    direction,
    amountFCFA: Math.abs(Math.round(amountFCFA)),
    cashReceivedFCFA: extra.cashReceivedFCFA ?? 0,
    changeReturnedFCFA: extra.changeReturnedFCFA ?? 0,
    reason,
    idempotencyKey: idempotencyKey || uid('idem'),
    operatorName: ident.email,
    createdAt: new Date().toISOString(),
    ...extra,
  };
}

function refreshSessionTotals(sessionId: string): void {
  const idx = state.cashSessions.findIndex((s) => s.id === sessionId);
  if (idx >= 0) {
    state.cashSessions[idx] = recalculateSessionFromLedger(state.cashSessions[idx], state.cashLedger);
  }
}

// Idempotence : mémorise la réponse d'une écriture financière. `build` doit
// retourner la charge utile à envoyer (qui est mise en cache), ou `undefined`
// s'il a déjà répondu lui-même (ex. erreur métier via fail()).
function idempotent(req: http.IncomingMessage, res: http.ServerResponse, endpoint: string, build: () => unknown): void {
  const key = req.headers['idempotency-key'];
  const cacheKey = typeof key === 'string' && key ? `${endpoint}::${key}` : '';
  if (cacheKey && state.idempotencyCache[cacheKey]) {
    send(res, 200, state.idempotencyCache[cacheKey].response);
    return;
  }
  const payload = build();
  if (payload !== undefined) {
    if (cacheKey) {
      state.idempotencyCache[cacheKey] = {
        endpoint,
        createdAt: new Date().toISOString(),
        response: payload,
      };
    }
    send(res, 200, payload);
  }
}

function stationOf(req: http.IncomingMessage, ident: TokenInfo): string {
  const fromHeader = req.headers['x-station-id'];
  return (typeof fromHeader === 'string' && fromHeader) || ident.stationId;
}

// ---------------------------------------------------------------------------
// Auth (contrat Supabase simulé)
// ---------------------------------------------------------------------------
route(
  'GET',
  '/api/v1/auth/config',
  (_req, res) => {
    send(res, 200, { mode: 'supabase', configured: true, emailActionsReady: true, signupReady: true });
  },
  true
);

route(
  'POST',
  '/api/v1/auth/login',
  (_req, res, _params, body) => {
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    if (!email || !password) return fail(res, 400, 'E-mail et mot de passe requis.');
    const user = resolveUser(email);
    send(res, 200, { session: issueSession(user, email) });
  },
  true
);

route(
  'POST',
  '/api/v1/auth/signup',
  (_req, res, _params, body) => {
    const email = String(body?.email ?? '').trim().toLowerCase();
    const password = String(body?.password ?? '');
    const fullName = String(body?.fullName ?? '').trim();
    if (!email || !password) return fail(res, 400, 'E-mail et mot de passe requis.');
    const user: DemoUser = {
      fullName: fullName || email.split('@')[0],
      role: 'TENANT_ADMIN',
      tenantId: 'tenant-lagunes',
      stationId: 'st-cocody',
    };
    DEMO_USERS[email] = user;
    const session = issueSession(user, email);
    send(res, 200, {
      message: 'Compte de démonstration créé. Vous pouvez accéder à votre espace.',
      pendingEmailConfirmation: false,
      accessToken: session.accessToken,
      refreshToken: session.refreshToken,
    });
  },
  true
);

route(
  'POST',
  '/api/v1/auth/recover',
  (_req, res) => {
    send(res, 200, {
      message: 'Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.',
    });
  },
  true
);

route(
  'POST',
  '/api/v1/auth/refresh',
  (_req, res, _params, body) => {
    const refreshToken = String(body?.refreshToken ?? '');
    const info = tokens.get(refreshToken);
    if (!info) return fail(res, 401, 'Session expirée, reconnectez-vous.');
    const user = resolveUser(info.email);
    send(res, 200, { session: issueSession(user, info.email) });
  },
  true
);

route(
  'POST',
  '/api/v1/auth/logout',
  (req, res) => {
    const header = req.headers.authorization;
    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    if (token) tokens.delete(token);
    send(res, 200, { ok: true });
  },
  true
);

route('GET', '/api/v1/auth/session', (req, res) => {
  const info = identOf(req)!;
  send(res, 200, {
    session: {
      expiresAt: info.expiresAt,
      email: info.email,
      tenantId: info.tenantId,
      stationId: info.stationId,
      role: info.role,
      actorRole: info.role,
    },
  });
});

route('POST', '/api/v1/auth/password', (_req, res) => {
  send(res, 200, { ok: true });
});

route('POST', '/api/v1/auth/onboarding', (_req, res, _params, body) => {
  const email = String(body?.email ?? body?.ownerEmail ?? '').trim().toLowerCase() || 'nouveau@demo.ci';
  const companyName = String(body?.companyName ?? 'Nouvelle Entreprise');
  const stationName = String(body?.stationName ?? 'Station Principale');
  const commune = String(body?.commune ?? 'Abidjan');
  const tenantId = uid('tenant');
  const stationId = uid('st');
  const tenant: Tenant = {
    id: tenantId,
    name: companyName,
    slug: companyName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'entreprise',
    planCode: 'STARTER',
    status: 'TRIAL',
    ownerEmail: email,
    subscriptionEndsAt: new Date(Date.now() + 28 * 86400000).toISOString(),
    createdAt: new Date().toISOString(),
  };
  state.tenants.push(tenant);
  state.stations.push({
    id: stationId,
    tenantId,
    code: 'ST-01',
    name: stationName,
    commune,
    isActive: true,
    createdAt: new Date().toISOString(),
  });
  state.bays.push({
    id: uid('bay'),
    tenantId,
    stationId,
    name: 'Baie 1',
    bayType: 'CLASSIQUE',
    status: 'LIBRE',
  });
  const user: DemoUser = { fullName: body?.fullName ?? 'Propriétaire', role: 'TENANT_ADMIN', tenantId, stationId };
  DEMO_USERS[email] = user;
  persist();
  send(res, 200, { session: issueSession(user, email) });
});

// ---------------------------------------------------------------------------
// Espace de travail & analytics
// ---------------------------------------------------------------------------
route('GET', '/api/v1/app/workspace', (req, res, _params, body, ident) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const requested = url.searchParams.get('stationId') || (req.headers['x-station-id'] as string) || ident.stationId;
  send(res, 200, { workspace: buildWorkspace(ident.tenantId, requested) });
});

route('GET', '/api/v1/app/analytics/overview', (req, res, _p, _b, ident) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const stationScope = url.searchParams.get('stationId') || 'ALL';
  const periodParam = url.searchParams.get('period') || '7d';
  const period = (['today', '7d', '30d'] as const).includes(periodParam as any)
    ? (periodParam as 'today' | '7d' | '30d')
    : '7d';
  send(res, 200, computeAnalyticsOverview(state, ident.tenantId, stationScope, period));
});

// ---------------------------------------------------------------------------
// Stations
// ---------------------------------------------------------------------------
route('POST', '/api/v1/app/stations', (_req, res, _p, body, ident) => {
  const name = String(body?.name ?? '').trim();
  const commune = String(body?.commune ?? '').trim();
  if (!name) return fail(res, 400, 'Nom de station requis');
  const planInfo = tenantPlan(ident.tenantId);
  const existing = state.stations.filter((s) => s.tenantId === ident.tenantId).length;
  if (existing >= planInfo.plan.entitlements.maxStations) {
    return fail(res, 403, `Le plan ${planInfo.plan.name} est limité à ${planInfo.plan.entitlements.maxStations} station(s).`);
  }
  const stationId = uid('st');
  state.stations.push({
    id: stationId,
    tenantId: ident.tenantId,
    code: body?.code?.trim() || `ST-${existing + 1}`,
    name,
    commune,
    isActive: true,
    createdAt: new Date().toISOString(),
  });
  state.bays.push({
    id: uid('bay'),
    tenantId: ident.tenantId,
    stationId,
    name: 'Baie 1',
    bayType: 'CLASSIQUE',
    status: 'LIBRE',
  });
  appendAuditLog(state, {
    tenantId: ident.tenantId,
    stationId,
    actorEmail: ident.email,
    actorRole: ident.role,
    action: 'STATION_CREATE',
    details: `Création de la station ${name}`,
  });
  persist();
  replyWorkspace(res, ident.tenantId, stationId);
});

// ---------------------------------------------------------------------------
// Commandes / tickets
// ---------------------------------------------------------------------------
route('POST', '/api/v1/app/orders', (req, res, _p, body, ident) => {
  idempotent(req, res, 'POST /orders', () => {
    try {
      assertTenantActive(state, ident.tenantId);
    } catch (err) {
      return fail(res, 403, (err as Error).message);
    }
    const licensePlate = String(body?.licensePlate ?? '').trim().toUpperCase();
    const packageId = String(body?.packageId ?? '');
    const pkg = state.packages.find((p) => p.id === packageId);
    if (!licensePlate) return fail(res, 400, 'Plaque d’immatriculation requise');
    if (!pkg) return fail(res, 400, 'Formule introuvable');
    const category = (body?.category ?? 'BERLINE') as VehicleCategory;
    const stationId = (req.headers['x-station-id'] as string) || ident.stationId;
    const extraOptionIds: string[] = Array.isArray(body?.extraOptionIds) ? body.extraOptionIds : [];
    const chosenOptions = state.options.filter((o) => extraOptionIds.includes(o.id));
    const basePriceFCFA = pkg.pricesFCFA[category] ?? 0;
    const optionsPriceFCFA = chosenOptions.reduce((sum, o) => sum + o.priceFCFA, 0);
    const loyaltyMatch = state.customers.find((c) => c.licensePlate === licensePlate);
    const isLoyaltyFree = Boolean(
      loyaltyMatch && loyaltyMatch.washCount > 0 && loyaltyMatch.washCount % 10 === 9
    );
    const discountFCFA = isLoyaltyFree ? basePriceFCFA : 0;
    const totalFCFA = Math.max(0, basePriceFCFA - discountFCFA + optionsPriceFCFA);
    const nowIso = new Date().toISOString();

    const ticket: WashTicket = {
      id: uid('tk'),
      tenantId: ident.tenantId,
      stationId,
      ticketNumber: nextTicketNumber(state),
      licensePlate,
      vehicleModel: String(body?.vehicleModel ?? '').trim() || 'Véhicule',
      category,
      clientName: String(body?.clientName ?? '').trim() || 'Client de passage',
      clientPhone: String(body?.clientPhone ?? '').trim(),
      packageId: pkg.id,
      packageName: pkg.name,
      extraOptions: chosenOptions.map((o) => o.name),
      status: 'EN_ATTENTE',
      basePriceFCFA,
      optionsPriceFCFA,
      discountFCFA,
      totalFCFA,
      isLoyaltyFree,
      washerCommissionFCFA: 0,
      createdAt: nowIso,
    };
    if (body?.bayId) {
      const bay = state.bays.find((b) => b.id === body.bayId && b.stationId === stationId);
      if (bay && bay.status === 'LIBRE') {
        bay.status = 'OCCUPEE';
        bay.currentTicketId = ticket.id;
        ticket.bayId = bay.id;
      }
    }
    if (body?.washerId) {
      const washer = state.washers.find((w) => w.id === body.washerId);
      if (washer) ticket.washerId = washer.id;
    }
    state.tickets.unshift(ticket);
    appendAuditLog(state, {
      tenantId: ident.tenantId,
      stationId,
      actorEmail: ident.email,
      actorRole: ident.role,
      action: 'ORDER_CREATE',
      details: `Ticket ${ticket.ticketNumber} · ${licensePlate} · ${totalFCFA} FCFA`,
    });
    persist();
    return { workspace: buildWorkspace(ident.tenantId, stationId) };
  });
});

route('PATCH', '/api/v1/app/orders/:id/status', (_req, res, params, body, ident) => {
  const ticket = state.tickets.find((t) => t.id === params.id);
  if (!ticket) return fail(res, 404, 'Ticket introuvable');
  const target = String(body?.status ?? '') as WashTicket['status'];
  if (!canTransitionTicket(ticket.status, target)) {
    return fail(res, 409, `Transition interdite : ${ticket.status} → ${target}`);
  }
  const nowIso = new Date().toISOString();
  if (body?.bayId !== undefined) {
    const previous = state.bays.find((b) => b.id === ticket.bayId);
    if (previous && previous.currentTicketId === ticket.id) {
      previous.currentTicketId = undefined as unknown as string;
      previous.status = 'LIBRE';
    }
    const bay = state.bays.find((b) => b.id === body.bayId && b.stationId === ticket.stationId);
    if (bay) {
      bay.currentTicketId = ticket.id;
      bay.status = 'OCCUPEE';
      ticket.bayId = bay.id;
    }
  }
  if (body?.washerId !== undefined) ticket.washerId = body.washerId || undefined;

  const freesBay = target === 'PRET_A_ENCAISSER' || target === 'ANNULE' || target === 'PAYE_ESPECES';
  if (freesBay && ticket.bayId) {
    const bay = state.bays.find((b) => b.id === ticket.bayId);
    if (bay && (bay.currentTicketId === ticket.id || target === 'ANNULE')) {
      bay.currentTicketId = undefined as unknown as string;
      bay.status = 'LIBRE';
    }
  }
  ticket.status = target;
  if (target === 'EN_LAVAGE') ticket.startedAt = nowIso;
  if (target === 'ANNULE') ticket.cancelReason = String(body?.cancelReason ?? 'Annulé');

  let smsLog: SmsMessageLog | null = null;
  const config =
    state.smsConfigs.find((c) => c.tenantId === ticket.tenantId) ??
    createDefaultSmsConfig(ticket.tenantId);
  if (target === 'PRET_A_ENCAISSER' && config.enabled && ticket.clientPhone) {
    const station = state.stations.find((s) => s.id === ticket.stationId)!;
    const messageBody = renderVehicleReadySms(config.templateText, {
      clientName: ticket.clientName,
      vehicleModel: ticket.vehicleModel,
      licensePlate: ticket.licensePlate,
      stationName: station?.name ?? 'WashPilot',
      ticketNumber: ticket.ticketNumber,
      totalFCFA: ticket.totalFCFA,
    });
    smsLog = simulateIvorianSmsDispatch({
      config,
      tenantId: ticket.tenantId,
      station: station!,
      recipientPhone: ticket.clientPhone,
      clientName: ticket.clientName,
      messageBody,
      triggerType: 'AUTO_VEHICLE_READY',
      triggeredBy: ident.email,
      ticket: { id: ticket.id, ticketNumber: ticket.ticketNumber, licensePlate: ticket.licensePlate },
    });
    state.smsLogs.unshift(smsLog);
  }

  appendAuditLog(state, {
    tenantId: ticket.tenantId,
    stationId: ticket.stationId,
    actorEmail: ident.email,
    actorRole: ident.role,
    action: 'ORDER_STATUS',
    details: `${ticket.ticketNumber}: ${target}`,
  });
  persist();
  send(res, 200, { workspace: buildWorkspace(ticket.tenantId, ticket.stationId), smsLog });
});

// ---------------------------------------------------------------------------
// Caisse
// ---------------------------------------------------------------------------
route('POST', '/api/v1/app/cash/open', (req, res, _p, body, ident) => {
  idempotent(req, res, 'POST /cash/open', () => {
    const stationId = (req.headers['x-station-id'] as string) || ident.stationId;
    const openingFloatFCFA = Math.round(Number(body?.openingFloatFCFA ?? 0));
    if (openingFloatFCFA <= 0) return fail(res, 400, 'Fond de caisse doit être strictement positif');
    if (openSessionOf(stationId)) return fail(res, 409, 'Une session de caisse est déjà ouverte');
    const nowIso = new Date().toISOString();
    const session: CashSession = {
      id: uid('sess'),
      tenantId: ident.tenantId,
      stationId,
      openedAt: nowIso,
      openingFloatFCFA,
      totalCashInFCFA: 0,
      totalCashOutFCFA: 0,
      totalRefundsFCFA: 0,
      expectedCashFCFA: openingFloatFCFA,
      openedBy: ident.email,
      status: 'OUVERTE',
    };
    state.cashSessions.unshift(session);
    state.cashLedger.unshift(
      ledgerEntry(ident, stationId, session.id, 'OPENING_FLOAT', 'IN', openingFloatFCFA, 'Fond de caisse initial', req.headers['idempotency-key'] as string || uid('idem'))
    );
    refreshSessionTotals(session.id);
    appendAuditLog(state, {
      tenantId: ident.tenantId,
      stationId,
      actorEmail: ident.email,
      actorRole: ident.role,
      action: 'CASH_OPEN',
      details: `Ouverture caisse · ${openingFloatFCFA} FCFA`,
    });
    persist();
    return { workspace: buildWorkspace(ident.tenantId, stationId) };
  });
});

route('POST', '/api/v1/app/cash/payments', (req, res, _p, body, ident) => {
  idempotent(req, res, 'POST /cash/payments', () => {
    const ticket = state.tickets.find((t) => t.id === body?.ticketId);
    if (!ticket) return fail(res, 404, 'Ticket introuvable');
    if (ticket.status !== 'PRET_A_ENCAISSER') return fail(res, 409, 'Le ticket doit être prêt à encaisser');
    const session = openSessionOf(ticket.stationId);
    if (!session) return fail(res, 409, 'Aucune session de caisse ouverte');
    const cashReceivedFCFA = Math.round(Number(body?.cashReceivedFCFA ?? 0));
    if (cashReceivedFCFA < ticket.totalFCFA) {
      return fail(res, 400, 'Montant reçu inférieur au total du ticket');
    }
    const changeReturnedFCFA = cashReceivedFCFA - ticket.totalFCFA;
    const nowIso = new Date().toISOString();
    state.cashLedger.unshift(
      ledgerEntry(ident, ticket.stationId, session.id, 'PAYMENT_IN', 'IN', ticket.totalFCFA,
        `Règlement ticket ${ticket.ticketNumber} · ${ticket.licensePlate}`,
        (req.headers['idempotency-key'] as string) || uid('idem'),
        { ticketId: ticket.id, cashReceivedFCFA, changeReturnedFCFA })
    );
    ticket.status = 'PAYE_ESPECES';
    ticket.paidAt = nowIso;

    // Commission laveur
    const pkg = state.packages.find((p) => p.id === ticket.packageId);
    if (ticket.washerId && pkg) {
      ticket.washerCommissionFCFA = Math.round((ticket.totalFCFA * pkg.commissionRatePercent) / 100);
    }

    // Fidélité
    let customer = state.customers.find((c) => c.licensePlate === ticket.licensePlate);
    if (!customer) {
      customer = {
        tenantId: ticket.tenantId,
        licensePlate: ticket.licensePlate,
        clientName: ticket.clientName,
        clientPhone: ticket.clientPhone,
        vehicleModel: ticket.vehicleModel,
        category: ticket.category,
        washCount: 0,
        totalSpentFCFA: 0,
        lastVisitAt: nowIso,
      };
      state.customers.unshift(customer);
    }
    customer.washCount += 1;
    customer.totalSpentFCFA += ticket.totalFCFA;
    customer.lastVisitAt = nowIso;
    customer.clientName = ticket.clientName || customer.clientName;
    customer.clientPhone = ticket.clientPhone || customer.clientPhone;

    // Déduction stock (consommation liée au forfait)
    if (pkg) {
      const deductions: Array<[string, number]> = [
        ['SHAMPOO', pkg.shampooMl],
        ['WAX', pkg.waxMl],
        ['RIM', pkg.rimCleanerMl],
      ];
      for (const [sku, milli] of deductions) {
        if (milli <= 0) continue;
        const item = state.inventory.find((i) => i.stationId === ticket.stationId && i.sku === sku);
        if (!item) continue;
        item.quantityMilli = Math.max(0, item.quantityMilli - milli);
        item.updatedAt = nowIso;
        const consumption: InventoryConsumption = {
          id: uid('cons'),
          tenantId: ticket.tenantId,
          stationId: ticket.stationId,
          ticketId: ticket.id,
          inventoryItemId: item.id,
          quantityMilliDeducted: milli,
          costFCFA: Math.round((milli / 1000) * item.unitCostFCFA),
          createdAt: nowIso,
        };
        state.inventoryConsumptions.unshift(consumption);
      }
    }

    refreshSessionTotals(session.id);
    appendAuditLog(state, {
      tenantId: ticket.tenantId,
      stationId: ticket.stationId,
      actorEmail: ident.email,
      actorRole: ident.role,
      action: 'CASH_PAYMENT',
      details: `Encaissement ${ticket.ticketNumber} · ${ticket.totalFCFA} FCFA`,
    });
    persist();
    return { workspace: buildWorkspace(ident.tenantId, ticket.stationId) };
  });
});

route('POST', '/api/v1/app/cash/refunds', (req, res, _p, body, ident) => {
  idempotent(req, res, 'POST /cash/refunds', () => {
    const { plan } = tenantPlan(ident.tenantId);
    if (!plan.entitlements.allowCompensatingRefunds) {
      return fail(res, 403, 'Les remboursements compensatoires ne sont pas inclus dans votre plan');
    }
    const parent = state.cashLedger.find((l) => l.id === body?.parentEntryId);
    if (!parent || parent.entryType !== 'PAYMENT_IN') return fail(res, 404, 'Paiement d’origine introuvable');
    const amountFCFA = Math.round(Number(body?.amountFCFA ?? 0));
    if (amountFCFA <= 0) return fail(res, 400, 'Montant de remboursement invalide');
    const alreadyRefunded = state.cashLedger
      .filter((l) => l.parentEntryId === parent.id && l.entryType === 'REFUND_OUT')
      .reduce((s, l) => s + l.amountFCFA, 0);
    if (alreadyRefunded + amountFCFA > parent.amountFCFA) {
      return fail(res, 400, 'Le cumul des remboursements dépasse le paiement d’origine');
    }
    const session = openSessionOf(parent.stationId);
    if (!session) return fail(res, 409, 'Aucune session de caisse ouverte');
    state.cashLedger.unshift(
      ledgerEntry(ident, parent.stationId, session.id, 'REFUND_OUT', 'OUT', amountFCFA,
        String(body?.reason ?? 'Remboursement compensatoire'),
        (req.headers['idempotency-key'] as string) || uid('idem'),
        { parentEntryId: parent.id, ticketId: parent.ticketId })
    );
    refreshSessionTotals(session.id);
    appendAuditLog(state, {
      tenantId: ident.tenantId,
      stationId: parent.stationId,
      actorEmail: ident.email,
      actorRole: ident.role,
      action: 'CASH_REFUND',
      details: `Remboursement ${amountFCFA} FCFA (parent ${parent.id})`,
    });
    persist();
    return { workspace: buildWorkspace(ident.tenantId, parent.stationId) };
  });
});

route('POST', '/api/v1/app/cash/expenses', (req, res, _p, body, ident) => {
  idempotent(req, res, 'POST /cash/expenses', () => {
    const stationId = (req.headers['x-station-id'] as string) || ident.stationId;
    const session = openSessionOf(stationId);
    if (!session) return fail(res, 409, 'Aucune session de caisse ouverte');
    const amountFCFA = Math.round(Number(body?.amountFCFA ?? 0));
    if (amountFCFA <= 0) return fail(res, 400, 'Montant de dépense invalide');
    const description = String(body?.description ?? '').trim() || 'Sortie de caisse';
    state.cashLedger.unshift(
      ledgerEntry(ident, stationId, session.id, 'EXPENSE_OUT', 'OUT', amountFCFA, description,
        (req.headers['idempotency-key'] as string) || uid('idem'),
        {
          expenseCategory: body?.category,
          washerId: body?.washerId,
        })
    );
    refreshSessionTotals(session.id);
    persist();
    return { workspace: buildWorkspace(ident.tenantId, stationId) };
  });
});

route('POST', '/api/v1/app/cash/washer-payouts', (req, res, _p, body, ident) => {
  idempotent(req, res, 'POST /cash/washer-payouts', () => {
    const stationId = (req.headers['x-station-id'] as string) || ident.stationId;
    const session = openSessionOf(stationId);
    if (!session) return fail(res, 409, 'Aucune session de caisse ouverte');
    const payouts: any[] = Array.isArray(body?.payouts) ? body.payouts : [];
    if (payouts.length === 0) return fail(res, 400, 'Aucun règlement à enregistrer');
    const note = String(body?.note ?? '').trim();
    for (const payout of payouts) {
      const washer = state.washers.find((w) => w.id === payout.washerId);
      const commission = Math.round(Number(payout.commissionSettledFCFA ?? 0));
      const tip = Math.round(Number(payout.tipFromDrawerFCFA ?? 0));
      const total = commission + tip;
      if (total <= 0) continue;
      state.cashLedger.unshift(
        ledgerEntry(ident, stationId, session.id, 'EXPENSE_OUT', 'OUT', total,
          `${payout.label?.trim() || `Règlement commission ${washer?.fullName ?? 'laveur'}`}${note ? ` · ${note}` : ''}`,
          (req.headers['idempotency-key'] as string) || uid('idem'),
          { washerId: payout.washerId, expenseCategory: 'AVANCE_LAVEUR' })
      );
    }
    refreshSessionTotals(session.id);
    persist();
    return { workspace: buildWorkspace(ident.tenantId, stationId) };
  });
});

route('POST', '/api/v1/app/cash/close', (req, res, _p, body, ident) => {
  idempotent(req, res, 'POST /cash/close', () => {
    const stationId = (req.headers['x-station-id'] as string) || ident.stationId;
    const session = openSessionOf(stationId);
    if (!session) return fail(res, 409, 'Aucune session de caisse ouverte');
    const recalculated = recalculateSessionFromLedger({ ...session }, state.cashLedger);
    const countedCashFCFA =
      body?.countedCashFCFA !== undefined && body?.countedCashFCFA !== null
        ? Math.round(Number(body.countedCashFCFA))
        : recalculated.expectedCashFCFA;
    const nowIso = new Date().toISOString();
    const closed: CashSession = {
      ...recalculated,
      status: 'CLOTUREE',
      closedAt: nowIso,
      countedCashFCFA,
      varianceFCFA: countedCashFCFA - recalculated.expectedCashFCFA,
      closedBy: ident.email,
      denominations: body?.denominations,
    };
    const idx = state.cashSessions.findIndex((s) => s.id === session.id);
    state.cashSessions[idx] = closed;
    appendAuditLog(state, {
      tenantId: ident.tenantId,
      stationId,
      actorEmail: ident.email,
      actorRole: ident.role,
      action: 'CASH_CLOSE',
      details: `Clôture caisse · attendu ${recalculated.expectedCashFCFA} · compté ${countedCashFCFA} FCFA`,
    });
    persist();
    return { workspace: buildWorkspace(ident.tenantId, stationId) };
  });
});

route('GET', '/api/v1/app/cash/closures-history', (req, res, _p, _b, ident) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  send(res, 200, computeCashClosuresHistory(state, {
    tenantId: ident.tenantId,
    stationScope: url.searchParams.get('stationId') || 'ALL',
    dateFrom: url.searchParams.get('dateFrom') ?? undefined,
    dateTo: url.searchParams.get('dateTo') ?? undefined,
    statusFilter: (url.searchParams.get('status') as 'ALL' | 'CLOTUREE' | 'OUVERTE') || 'ALL',
    onlyVariance: url.searchParams.get('onlyVariance') === 'true',
  }));
});

// ---------------------------------------------------------------------------
// Baies & laveurs
// ---------------------------------------------------------------------------
route('PATCH', '/api/v1/app/bays/:id', (_req, res, params, body, ident) => {
  const bay = state.bays.find((b) => b.id === params.id);
  if (!bay) return fail(res, 404, 'Baie introuvable');
  const status = String(body?.status ?? '') as BayStatus;
  if (!['LIBRE', 'OCCUPEE', 'MAINTENANCE'].includes(status)) return fail(res, 400, 'Statut de baie invalide');
  if (status !== 'OCCUPEE') bay.currentTicketId = undefined as unknown as string;
  bay.status = status;
  persist();
  replyWorkspace(res, ident.tenantId, bay.stationId);
});

route('POST', '/api/v1/app/washers', (req, res, _p, body, ident) => {
  const fullName = String(body?.fullName ?? '').trim();
  if (!fullName) return fail(res, 400, 'Nom du laveur requis');
  const stationId = (req.headers['x-station-id'] as string) || ident.stationId;
  const washer: Washer = {
    id: uid('wsh'),
    tenantId: ident.tenantId,
    stationId,
    fullName,
    phone: String(body?.phone ?? '').trim(),
    specialty: String(body?.specialty ?? '').trim() || 'Polyvalent',
    status: 'DISPONIBLE',
    teamRole: (body?.teamRole as Washer['teamRole']) ?? 'LAVEUR',
    rotationGroup: (body?.rotationGroup as Washer['rotationGroup']) ?? 'EQUIPE_A',
  };
  state.washers.unshift(washer);
  persist();
  replyWorkspace(res, ident.tenantId, stationId);
});

route('PATCH', '/api/v1/app/washers/:id/status', (_req, res, params, body, ident) => {
  const washer = state.washers.find((w) => w.id === params.id);
  if (!washer) return fail(res, 404, 'Laveur introuvable');
  const status = String(body?.status ?? '') as Washer['status'];
  if (!['DISPONIBLE', 'EN_POSTE', 'REPOS'].includes(status)) return fail(res, 400, 'Statut invalide');
  washer.status = status;
  persist();
  replyWorkspace(res, ident.tenantId, washer.stationId);
});

route('PATCH', '/api/v1/app/washers/:id/role', (_req, res, params, body, ident) => {
  const washer = state.washers.find((w) => w.id === params.id);
  if (!washer) return fail(res, 404, 'Laveur introuvable');
  if (body?.teamRole) washer.teamRole = body.teamRole;
  if (body?.rotationGroup) washer.rotationGroup = body.rotationGroup;
  persist();
  replyWorkspace(res, ident.tenantId, washer.stationId);
});

// ---------------------------------------------------------------------------
// Inventaire
// ---------------------------------------------------------------------------
route('POST', '/api/v1/app/inventory', (req, res, _p, body, ident) => {
  const name = String(body?.name ?? '').trim();
  if (!name) return fail(res, 400, 'Nom d’article requis');
  const stationId = (req.headers['x-station-id'] as string) || ident.stationId;
  const quantity = Math.max(0, Number(body?.quantity ?? 0));
  const minThreshold = Math.max(0, Number(body?.minThreshold ?? 0));
  const item: InventoryItem = {
    id: uid('inv'),
    tenantId: ident.tenantId,
    stationId,
    sku: uid('SKU').toUpperCase(),
    name,
    unit: String(body?.unit ?? '').trim() || 'unité',
    quantityMilli: Math.round(quantity * 1000),
    minThresholdMilli: Math.round(minThreshold * 1000),
    unitCostFCFA: Math.max(0, Math.round(Number(body?.unitCostFCFA ?? 0))),
    updatedAt: new Date().toISOString(),
  };
  state.inventory.unshift(item);
  persist();
  replyWorkspace(res, ident.tenantId, stationId);
});

route('POST', '/api/v1/app/inventory/:id/restock', (req, res, params, body, ident) => {
  idempotent(req, res, `POST /inventory/${params.id}/restock`, () => {
    const item = state.inventory.find((i) => i.id === params.id);
    if (!item) return fail(res, 404, 'Article introuvable');
    const quantityAdded = Math.max(0, Number(body?.quantityAdded ?? 0));
    if (quantityAdded <= 0) return fail(res, 400, 'Quantité à ajouter invalide');
    item.quantityMilli += Math.round(quantityAdded * 1000);
    item.updatedAt = new Date().toISOString();
    if (body?.recordCashExpense) {
      const session = openSessionOf(item.stationId);
      const cost = Math.round(quantityAdded * item.unitCostFCFA);
      if (session && cost > 0) {
        state.cashLedger.unshift(
          ledgerEntry(ident, item.stationId, session.id, 'EXPENSE_OUT', 'OUT', cost,
            `Restock inventaire · ${item.name}`,
            (req.headers['idempotency-key'] as string) || uid('idem'),
            { expenseCategory: 'PRODUITS' })
        );
        refreshSessionTotals(session.id);
      }
    }
    persist();
    return { workspace: buildWorkspace(ident.tenantId, item.stationId) };
  });
});

route('POST', '/api/v1/app/inventory/:id/consume', (_req, res, params, body, ident) => {
  const item = state.inventory.find((i) => i.id === params.id);
  if (!item) return fail(res, 404, 'Article introuvable');
  const quantityUsed = Math.max(0, Number(body?.quantityUsed ?? 0));
  if (quantityUsed <= 0) return fail(res, 400, 'Quantité utilisée invalide');
  item.quantityMilli = Math.max(0, item.quantityMilli - Math.round(quantityUsed * 1000));
  item.updatedAt = new Date().toISOString();
  persist();
  replyWorkspace(res, ident.tenantId, item.stationId);
});

route('PATCH', '/api/v1/app/inventory/:id/threshold', (_req, res, params, body, ident) => {
  const item = state.inventory.find((i) => i.id === params.id);
  if (!item) return fail(res, 404, 'Article introuvable');
  const minThreshold = Math.max(0, Number(body?.minThreshold ?? 0));
  item.minThresholdMilli = Math.round(minThreshold * 1000);
  item.updatedAt = new Date().toISOString();
  persist();
  replyWorkspace(res, ident.tenantId, item.stationId);
});

route('DELETE', '/api/v1/app/inventory/:id', (_req, res, params, _body, ident) => {
  const idx = state.inventory.findIndex((i) => i.id === params.id);
  if (idx < 0) return fail(res, 404, 'Article introuvable');
  const item = state.inventory[idx];
  const consumed = state.inventoryConsumptions.some((c) => c.inventoryItemId === item.id);
  if (consumed) {
    return fail(res, 409, 'Article déjà utilisé dans l’historique des consommations : suppression impossible');
  }
  state.inventory.splice(idx, 1);
  persist();
  replyWorkspace(res, ident.tenantId, item.stationId);
});

// ---------------------------------------------------------------------------
// Paramètres
// ---------------------------------------------------------------------------
route('PATCH', '/api/v1/app/settings/company', (req, res, _p, body, ident) => {
  const tenant = state.tenants.find((t) => t.id === ident.tenantId);
  if (!tenant) return fail(res, 404, 'Entreprise introuvable');
  if (typeof body?.tenantName === 'string' && body.tenantName.trim()) tenant.name = body.tenantName.trim();
  if (typeof body?.ownerEmail === 'string' && body.ownerEmail.trim()) tenant.ownerEmail = body.ownerEmail.trim();
  // Marque blanche : chaîne vide = retour à la marque standard WashPilot
  if (typeof body?.appName === 'string') tenant.appName = body.appName.trim() || undefined;
  if (typeof body?.appLogo === 'string') tenant.appLogo = body.appLogo.trim() || undefined;
  const stationId = (stationOf(req, ident)) || ident.stationId;
  const station = state.stations.find((s) => s.id === stationId);
  if (station) {
    if (typeof body?.stationName === 'string' && body.stationName.trim()) station.name = body.stationName.trim();
    if (typeof body?.stationCode === 'string' && body.stationCode.trim()) station.code = body.stationCode.trim();
    if (typeof body?.commune === 'string' && body.commune.trim()) station.commune = body.commune.trim();
    if (typeof body?.phone === 'string') station.phone = body.phone.trim();
    if (typeof body?.receiptFooter === 'string') station.receiptFooter = body.receiptFooter;
    if (body?.defaultOpeningFloatFCFA !== undefined) {
      station.defaultOpeningFloatFCFA = Math.max(0, Math.round(Number(body.defaultOpeningFloatFCFA)));
    }
  }
  persist();
  replyWorkspace(res, ident.tenantId, stationId);
});

route('POST', '/api/v1/app/settings/bays', (req, res, _p, body, ident) => {
  const name = String(body?.name ?? '').trim();
  if (!name) return fail(res, 400, 'Nom de baie requis');
  const stationId = (stationOf(req, ident)) || ident.stationId;
  state.bays.push({
    id: uid('bay'),
    tenantId: ident.tenantId,
    stationId,
    name,
    bayType: String(body?.bayType ?? '').trim() || 'CLASSIQUE',
    status: 'LIBRE',
  });
  persist();
  replyWorkspace(res, ident.tenantId, stationId);
});

route('PATCH', '/api/v1/app/settings/bays/:id', (_req, res, params, body, ident) => {
  const bay = state.bays.find((b) => b.id === params.id);
  if (!bay) return fail(res, 404, 'Baie introuvable');
  if (typeof body?.name === 'string' && body.name.trim()) bay.name = body.name.trim();
  if (typeof body?.bayType === 'string' && body.bayType.trim()) bay.bayType = body.bayType.trim();
  persist();
  replyWorkspace(res, ident.tenantId, bay.stationId);
});

route('PUT', '/api/v1/app/settings/tariffs', (req, res, _p, body, ident) => {
  const packages: any[] = Array.isArray(body?.packages) ? body.packages : [];
  const options: any[] = Array.isArray(body?.options) ? body.options : [];
  for (const update of packages) {
    const pkg = state.packages.find((p) => p.id === update.id);
    if (!pkg) continue;
    if (update.durationMinutes !== undefined) pkg.durationMinutes = Math.max(0, Math.round(Number(update.durationMinutes)));
    if (update.commissionRatePercent !== undefined) {
      pkg.commissionRatePercent = Math.max(0, Math.min(100, Number(update.commissionRatePercent)));
    }
    if (update.pricesFCFA && typeof update.pricesFCFA === 'object') {
      pkg.pricesFCFA = { ...pkg.pricesFCFA, ...update.pricesFCFA };
    }
  }
  for (const update of options) {
    const option = state.options.find((o) => o.id === update.id);
    if (option && update.priceFCFA !== undefined) {
      option.priceFCFA = Math.max(0, Math.round(Number(update.priceFCFA)));
    }
  }
  appendAuditLog(state, {
    tenantId: ident.tenantId,
    actorEmail: ident.email,
    actorRole: ident.role,
    action: 'SETTINGS_TARIFFS',
    details: 'Mise à jour des tarifs',
  });
  persist();
  replyWorkspace(res, ident.tenantId, stationOf(req, ident));
});

// ---------------------------------------------------------------------------
// SMS
// ---------------------------------------------------------------------------
route('GET', '/api/v1/app/sms/config', (req, res, _p, _b, ident) => {
  const config =
    state.smsConfigs.find((c) => c.tenantId === ident.tenantId) ??
    createDefaultSmsConfig(ident.tenantId);
  send(res, 200, config);
});

route('PUT', '/api/v1/app/sms/config', (req, res, _p, body, ident) => {
  let config = state.smsConfigs.find((c) => c.tenantId === ident.tenantId);
  if (!config) {
    config = createDefaultSmsConfig(ident.tenantId);
    state.smsConfigs.unshift(config);
  }
  if (body?.enabled !== undefined) config.enabled = Boolean(body.enabled);
  if (body?.provider) config.provider = body.provider;
  if (typeof body?.senderId === 'string') config.senderId = body.senderId.trim().slice(0, 11).toUpperCase();
  if (typeof body?.templateText === 'string') config.templateText = body.templateText;
  if (body?.costPerSmsFCFA !== undefined) config.costPerSmsFCFA = Math.max(0, Math.round(Number(body.costPerSmsFCFA)));
  if (body?.simulateFailureRatePercent !== undefined) {
    config.simulateFailureRatePercent = Math.max(0, Math.min(100, Math.round(Number(body.simulateFailureRatePercent))));
  }
  config.updatedAt = new Date().toISOString();
  persist();
  replyWorkspace(res, ident.tenantId, stationOf(req, ident));
});

route('GET', '/api/v1/app/sms/logs', (req, res, _p, _b, ident) => {
  const stationId = stationOf(req, ident);
  send(res, 200, state.smsLogs.filter((l) => l.tenantId === ident.tenantId && l.stationId === stationId).slice(0, 60));
});

route('POST', '/api/v1/app/sms/send', (req, res, _p, body, ident) => {
  const stationId = stationOf(req, ident);
  const station = state.stations.find((s) => s.id === stationId)!;
  const config =
    state.smsConfigs.find((c) => c.tenantId === ident.tenantId) ??
    createDefaultSmsConfig(ident.tenantId);
  const ticket = body?.ticketId ? state.tickets.find((t) => t.id === body.ticketId) : undefined;
  const recipientPhone = String(body?.recipientPhone ?? ticket?.clientPhone ?? '').trim();
  const clientName = String(body?.clientName ?? ticket?.clientName ?? 'Client').trim();
  const customMessage = String(body?.customMessage ?? '').trim();
  const messageBody =
    customMessage ||
    renderVehicleReadySms(config.templateText, {
      clientName,
      vehicleModel: ticket?.vehicleModel ?? '',
      licensePlate: ticket?.licensePlate ?? '',
      stationName: station?.name ?? 'WashPilot',
      ticketNumber: ticket?.ticketNumber ?? '',
      totalFCFA: ticket?.totalFCFA ?? 0,
    });
  const smsLog = simulateIvorianSmsDispatch({
    config,
    tenantId: ident.tenantId,
    station: station!,
    recipientPhone,
    clientName,
    messageBody,
    triggerType: body?.triggerType === 'GATEWAY_TEST' ? 'GATEWAY_TEST' : 'MANUAL_RESEND',
    triggeredBy: ident.email,
    ticket: ticket
      ? { id: ticket.id, ticketNumber: ticket.ticketNumber, licensePlate: ticket.licensePlate }
      : undefined,
  });
  state.smsLogs.unshift(smsLog);
  persist();
  send(res, 200, { workspace: buildWorkspace(ident.tenantId, stationId), smsLog });
});

// ---------------------------------------------------------------------------
// Planning
// ---------------------------------------------------------------------------
route('GET', '/api/v1/app/planning/shifts', (req, res, _p, _b, ident) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const stationId = url.searchParams.get('stationId') || stationOf(req, ident);
  send(res, 200, state.weeklyShifts.filter((s) => s.stationId === stationId));
});

route('PUT', '/api/v1/app/planning/shifts', (_req, res, _p, body, ident) => {
  const washerId = String(body?.washerId ?? '');
  const dateISO = String(body?.dateISO ?? '');
  const shiftType = String(body?.shiftType ?? '') as ShiftType;
  const washer = state.washers.find((w) => w.id === washerId);
  if (!washer) return fail(res, 404, 'Laveur introuvable');
  if (!isValidISODate(dateISO)) return fail(res, 400, 'Date invalide (format AAAA-MM-JJ attendu)');
  const stationId = washer.stationId;
  const weekStartISO = getMondayISO(dateISO);
  const dayIndex = Math.round(
    (new Date(`${dateISO}T12:00:00Z`).getTime() - new Date(`${weekStartISO}T12:00:00Z`).getTime()) / 86400000
  );
  const window = getShiftDefaultWindow(shiftType);
  const existing = state.weeklyShifts.find(
    (s) => s.washerId === washerId && s.dateISO === dateISO && s.stationId === stationId
  );
  const nowIso = new Date().toISOString();
  const base: WeeklyShiftAssignment = existing ?? {
    id: uid('shf'),
    tenantId: ident.tenantId,
    stationId,
    weekStartISO,
    dayIndex,
    dateISO,
    washerId,
    shiftType,
    attendance: 'PLANIFIE',
    startTime: window.startTime,
    endTime: window.endTime,
    updatedBy: ident.email,
    updatedAt: nowIso,
  };
  base.shiftType = shiftType;
  base.startTime = window.startTime;
  base.endTime = window.endTime;
  if (body?.attendance) base.attendance = body.attendance as AttendanceState;
  if (body?.checkInTime !== undefined) base.checkInTime = body.checkInTime;
  if (body?.note !== undefined) base.note = body.note;
  base.updatedBy = ident.email;
  base.updatedAt = nowIso;
  if (!existing) state.weeklyShifts.push(base);
  persist();
  replyWorkspace(res, ident.tenantId, stationId);
});

route('POST', '/api/v1/app/planning/rotate', (req, res, _p, body, ident) => {
  const weekStartISO = String(body?.weekStartISO ?? '');
  if (!isValidISODate(weekStartISO)) return fail(res, 400, 'Semaine invalide (format AAAA-MM-JJ attendu)');
  const stationId = stationOf(req, ident);
  const mode = body?.mode === 'EQUIPE_CONTINU' ? 'EQUIPE_CONTINU' : 'MATIN_SOIR_ALTERNE';
  const generated = generateWeeklyRotationForStation({
    tenantId: ident.tenantId,
    stationId,
    weekStartISO,
    washers: state.washers.filter((w) => w.stationId === stationId),
    approvedLeaves: state.leaveRequests.filter((l) => l.stationId === stationId && l.status === 'APPROUVE'),
    mode,
    actorEmail: ident.email,
  });
  state.weeklyShifts = state.weeklyShifts.filter(
    (s) => !(s.stationId === stationId && s.weekStartISO === weekStartISO)
  ).concat(generated);
  persist();
  replyWorkspace(res, ident.tenantId, stationId);
});

route('GET', '/api/v1/app/planning/leaves', (req, res, _p, _b, ident) => {
  const stationId = stationOf(req, ident);
  send(res, 200, state.leaveRequests.filter((l) => l.stationId === stationId));
});

route('POST', '/api/v1/app/planning/leaves', (req, res, _p, body, ident) => {
  const washerId = String(body?.washerId ?? '');
  const washer = state.washers.find((w) => w.id === washerId);
  if (!washer) return fail(res, 404, 'Laveur introuvable');
  const startDateISO = String(body?.startDateISO ?? '');
  const endDateISO = String(body?.endDateISO ?? '');
  if (!isValidISODate(startDateISO) || !isValidISODate(endDateISO) || endDateISO < startDateISO) {
    return fail(res, 400, 'Période de congé invalide');
  }
  const leave: StaffLeaveRequest = {
    id: uid('lv'),
    tenantId: ident.tenantId,
    stationId: washer.stationId,
    washerId,
    leaveType: (body?.leaveType as StaffLeaveRequest['leaveType']) ?? 'CONGE_ANNUEL',
    startDateISO,
    endDateISO,
    reason: String(body?.reason ?? '').trim() || 'Congé',
    status: 'EN_ATTENTE',
    createdAt: new Date().toISOString(),
  };
  state.leaveRequests.unshift(leave);
  persist();
  replyWorkspace(res, ident.tenantId, washer.stationId);
});

route('PATCH', '/api/v1/app/planning/leaves/:id', (_req, res, params, body, ident) => {
  const leave = state.leaveRequests.find((l) => l.id === params.id);
  if (!leave) return fail(res, 404, 'Demande introuvable');
  const status = String(body?.status ?? '');
  if (!['APPROUVE', 'REFUSE'].includes(status)) return fail(res, 400, 'Statut invalide');
  leave.status = status as StaffLeaveRequest['status'];
  leave.reviewedBy = ident.email;
  if (leave.status === 'APPROUVE') {
    applyLeaveToWeeklyShifts(state, leave, ident.email);
  }
  persist();
  replyWorkspace(res, ident.tenantId, leave.stationId);
});

// ---------------------------------------------------------------------------
// Reset démo
// ---------------------------------------------------------------------------
route('POST', '/api/v1/app/reset-demo', (_req, res) => {
  state = createInitialState();
  extras = defaultExtras();
  tokens.clear();
  persist();
  send(res, 200, { ok: true });
});

// ---------------------------------------------------------------------------
// RBAC — membres, permissions, rôles
// ---------------------------------------------------------------------------
route('GET', '/api/v1/app/members', (_req, res) => {
  send(res, 200, extras.members);
});

route('POST', '/api/v1/app/members', (_req, res, _p, body) => {
  const email = String(body?.email ?? '').trim().toLowerCase();
  const role = String(body?.role ?? 'CASHIER') as UserRole;
  if (!email) return fail(res, 400, 'E-mail du membre requis');
  if (extras.members.some((m) => m.email === email)) return fail(res, 409, 'Ce membre existe déjà');
  const member: Member = {
    id: uid('mb'),
    userId: uid('usr'),
    email,
    fullName: email.split('@')[0] || email,
    role,
    status: String(body?.status ?? 'ACTIF'),
    createdAt: new Date().toISOString(),
  };
  extras.members.push(member);
  persist();
  send(res, 200, { ok: true, memberId: member.id, email, message: 'Invitation envoyée (démo).' });
});

route('PATCH', '/api/v1/app/members/:id', (_req, res, params, body) => {
  const member = extras.members.find((m) => m.id === params.id);
  if (!member) return fail(res, 404, 'Membre introuvable');
  if (body?.role) member.role = body.role as UserRole;
  if (body?.status) member.status = String(body.status);
  persist();
  send(res, 200, { ok: true });
});

route('GET', '/api/v1/app/members/:id/permissions', (_req, res, params) => {
  const overrides = extras.memberPermissions[params.id] ?? [];
  const base: MemberPermission[] = PERMISSION_CATALOG.map((p) => ({
    slug: p.slug,
    allowed: overrides.find((o) => o.slug === p.slug)?.allowed ?? true,
  }));
  send(res, 200, base);
});

route('PUT', '/api/v1/app/members/:id/permissions', (_req, res, params, body) => {
  const permissions = body?.permissions && typeof body.permissions === 'object' ? body.permissions : {};
  extras.memberPermissions[params.id] = Object.entries(permissions as Record<string, boolean>).map(
    ([slug, allowed]) => ({ slug, allowed: Boolean(allowed) })
  );
  persist();
  send(res, 200, { ok: true });
});

route('GET', '/api/v1/app/permissions', (_req, res) => {
  send(res, 200, extras.permissions);
});

route('GET', '/api/v1/app/roles', (_req, res) => {
  send(res, 200, extras.roles);
});

route('POST', '/api/v1/app/roles', (_req, res, _p, body) => {
  const name = String(body?.name ?? '').trim();
  const slug = String(body?.slug ?? '').trim();
  if (!name || !slug) return fail(res, 400, 'Nom et slug du rôle requis');
  const role: Role = {
    id: uid('role'),
    name,
    slug,
    isSystem: false,
    description: String(body?.description ?? ''),
    createdAt: new Date().toISOString(),
  };
  extras.roles.push(role);
  persist();
  send(res, 200, { ok: true, roleId: role.id });
});

// ---------------------------------------------------------------------------
// Catalogue — catégories de véhicules & prestations
// ---------------------------------------------------------------------------
route('GET', '/api/v1/app/vehicle-categories', (_req, res) => {
  send(res, 200, extras.vehicleCategories);
});

route('POST', '/api/v1/app/vehicle-categories', (_req, res, _p, body) => {
  const name = String(body?.name ?? '').trim();
  const slug = String(body?.slug ?? '').trim();
  if (!name || !slug) return fail(res, 400, 'Nom et slug requis');
  const category: BusinessVehicleCategory = {
    id: uid('vc'),
    name,
    slug,
    description: String(body?.description ?? ''),
    displayOrder: Math.round(Number(body?.displayOrder ?? extras.vehicleCategories.length + 1)),
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  extras.vehicleCategories.push(category);
  persist();
  send(res, 200, { ok: true, id: category.id });
});

route('PATCH', '/api/v1/app/vehicle-categories/:id', (_req, res, params, body) => {
  const category = extras.vehicleCategories.find((c) => c.id === params.id);
  if (!category) return fail(res, 404, 'Catégorie introuvable');
  if (typeof body?.name === 'string') category.name = body.name;
  if (typeof body?.description === 'string') category.description = body.description;
  if (body?.displayOrder !== undefined) category.displayOrder = Math.round(Number(body.displayOrder));
  if (body?.isActive !== undefined) category.isActive = Boolean(body.isActive);
  persist();
  send(res, 200, { ok: true });
});

function seedServicesFromPackages(): void {
  if (extras.services.length > 0) return;
  const nowIso = new Date().toISOString();
  extras.services = state.packages.map((p, idx) => ({
    id: uid('svc'),
    categoryId: extras.vehicleCategories[idx % extras.vehicleCategories.length]?.id,
    categoryName: extras.vehicleCategories[idx % extras.vehicleCategories.length]?.name,
    name: p.name,
    description: p.description,
    durationMinutes: p.durationMinutes,
    commissionRate: p.commissionRatePercent,
    shampooMl: p.shampooMl,
    waxMl: p.waxMl,
    rimCleanerMl: p.rimCleanerMl,
    isActive: true,
    displayOrder: idx + 1,
    createdAt: nowIso,
    // Champ démo servant de prix de base aux commandes de lavage
    ...( { priceFCFA: Object.values(p.pricesFCFA)[1] ?? Object.values(p.pricesFCFA)[0] ?? 5000 } as object),
  })) as Service[];
}

route('GET', '/api/v1/app/services', (_req, res) => {
  seedServicesFromPackages();
  send(res, 200, extras.services);
});

route('POST', '/api/v1/app/services', (_req, res, _p, body) => {
  seedServicesFromPackages();
  const name = String(body?.name ?? '').trim();
  if (!name) return fail(res, 400, 'Nom de prestation requis');
  const service = {
    id: uid('svc'),
    categoryId: body?.categoryId,
    categoryName: extras.vehicleCategories.find((c) => c.id === body?.categoryId)?.name ?? '',
    name,
    description: String(body?.description ?? ''),
    durationMinutes: Math.round(Number(body?.durationMinutes ?? 30)),
    commissionRate: Number(body?.commissionRate ?? 30),
    shampooMl: Math.round(Number(body?.shampooMl ?? 0)),
    waxMl: Math.round(Number(body?.waxMl ?? 0)),
    rimCleanerMl: Math.round(Number(body?.rimCleanerMl ?? 0)),
    isActive: true,
    displayOrder: Math.round(Number(body?.displayOrder ?? extras.services.length + 1)),
    createdAt: new Date().toISOString(),
    priceFCFA: Math.round(Number(body?.priceFCFA ?? 5000)),
  } as Service & { priceFCFA: number };
  extras.services.push(service);
  persist();
  send(res, 200, { ok: true, id: service.id });
});

route('PATCH', '/api/v1/app/services/:id', (_req, res, params, body) => {
  const service = extras.services.find((s) => s.id === params.id) as (Service & { priceFCFA?: number }) | undefined;
  if (!service) return fail(res, 404, 'Prestation introuvable');
  for (const key of ['name', 'description', 'categoryId'] as const) {
    if (typeof body?.[key] === 'string') (service as any)[key] = body[key];
  }
  for (const key of ['durationMinutes', 'commissionRate', 'shampooMl', 'waxMl', 'rimCleanerMl', 'displayOrder', 'priceFCFA'] as const) {
    if (body?.[key] !== undefined) (service as any)[key] = Number(body[key]);
  }
  if (body?.isActive !== undefined) service.isActive = Boolean(body.isActive);
  persist();
  send(res, 200, { ok: true });
});

// ---------------------------------------------------------------------------
// CRM — clients, véhicules, commandes de lavage
// ---------------------------------------------------------------------------
route('GET', '/api/v1/app/customers', (_req, res) => {
  send(res, 200, extras.crmCustomers);
});

route('POST', '/api/v1/app/customers', (_req, res, _p, body) => {
  const name = String(body?.name ?? '').trim();
  const phone = String(body?.phone ?? '').trim();
  if (!name || !phone) return fail(res, 400, 'Nom et téléphone requis');
  const customer: Customer = {
    id: uid('cus'),
    name,
    phone,
    email: body?.email,
    address: body?.address,
    vehiclePlate: body?.vehiclePlate ? String(body.vehiclePlate).toUpperCase() : undefined,
    vehicleModel: body?.vehicleModel,
    category: body?.category,
    totalSpentFCFA: 0,
    washCount: 0,
    createdAt: new Date().toISOString(),
  };
  extras.crmCustomers.unshift(customer);
  persist();
  send(res, 200, { ok: true, id: customer.id });
});

route('PATCH', '/api/v1/app/customers/:id', (_req, res, params, body) => {
  const customer = extras.crmCustomers.find((c) => c.id === params.id);
  if (!customer) return fail(res, 404, 'Client introuvable');
  for (const key of ['name', 'phone', 'email', 'address', 'vehicleModel', 'category'] as const) {
    if (typeof body?.[key] === 'string') (customer as any)[key] = body[key];
  }
  if (typeof body?.vehiclePlate === 'string') customer.vehiclePlate = body.vehiclePlate.toUpperCase();
  persist();
  send(res, 200, { ok: true });
});

route('GET', '/api/v1/app/vehicles', (_req, res) => {
  send(res, 200, extras.crmVehicles);
});

route('POST', '/api/v1/app/vehicles', (_req, res, _p, body) => {
  const licensePlate = String(body?.licensePlate ?? '').trim().toUpperCase();
  const model = String(body?.model ?? '').trim();
  if (!licensePlate || !model) return fail(res, 400, 'Plaque et modèle requis');
  const vehicle: Vehicle = {
    id: uid('veh'),
    customerId: body?.customerId,
    licensePlate,
    model,
    categoryId: body?.categoryId,
    categoryName: extras.vehicleCategories.find((c) => c.id === body?.categoryId)?.name,
    isActive: true,
    createdAt: new Date().toISOString(),
  };
  extras.crmVehicles.unshift(vehicle);
  persist();
  send(res, 200, { ok: true, id: vehicle.id });
});

route('PATCH', '/api/v1/app/vehicles/:id', (_req, res, params, body) => {
  const vehicle = extras.crmVehicles.find((v) => v.id === params.id);
  if (!vehicle) return fail(res, 404, 'Véhicule introuvable');
  if (typeof body?.licensePlate === 'string') vehicle.licensePlate = body.licensePlate.toUpperCase();
  if (typeof body?.model === 'string') vehicle.model = body.model;
  if (typeof body?.categoryId === 'string') {
    vehicle.categoryId = body.categoryId;
    vehicle.categoryName = extras.vehicleCategories.find((c) => c.id === body.categoryId)?.name;
  }
  if (body?.isActive !== undefined) vehicle.isActive = Boolean(body.isActive);
  persist();
  send(res, 200, { ok: true });
});

route('GET', '/api/v1/app/wash-orders', (_req, res) => {
  send(res, 200, extras.washOrders);
});

route('POST', '/api/v1/app/wash-orders', (_req, res, _p, body) => {
  seedServicesFromPackages();
  const licensePlate = String(body?.licensePlate ?? '').trim().toUpperCase();
  const vehicleModel = String(body?.vehicleModel ?? '').trim();
  const service = extras.services.find((s) => s.id === body?.serviceId) as (Service & { priceFCFA?: number }) | undefined;
  if (!licensePlate || !vehicleModel || !service) return fail(res, 400, 'Plaque, modèle et prestation requis');
  const basePriceFCFA = Math.round(Number((service as any).priceFCFA ?? 5000));
  const customer = extras.crmCustomers.find((c) => c.id === body?.customerId);
  const order: WashOrder = {
    id: uid('wo'),
    orderNumber: `CMD-${String(extras.washOrders.length + 1).padStart(4, '0')}`,
    customerId: body?.customerId,
    customerName: customer?.name,
    vehicleId: body?.vehicleId,
    licensePlate,
    vehicleModel,
    category: String(body?.category ?? 'BERLINE'),
    serviceId: service.id,
    serviceName: service.name,
    basePriceFCFA,
    optionsPriceFCFA: 0,
    discountFCFA: 0,
    totalFCFA: basePriceFCFA,
    status: 'EN_ATTENTE',
    createdAt: new Date().toISOString(),
  };
  extras.washOrders.unshift(order);
  persist();
  send(res, 200, { ok: true, id: order.id, orderNumber: order.orderNumber, totalFCFA: order.totalFCFA });
});

route('PATCH', '/api/v1/app/wash-orders/:id', (_req, res, params, body) => {
  const order = extras.washOrders.find((o) => o.id === params.id);
  if (!order) return fail(res, 404, 'Commande introuvable');
  if (body?.status) order.status = body.status as WashOrder['status'];
  if (body?.bayId !== undefined) order.bayId = body.bayId;
  if (body?.washerId !== undefined) order.washerId = body.washerId;
  persist();
  send(res, 200, { ok: true });
});

// ---------------------------------------------------------------------------
// Abonnement client
// ---------------------------------------------------------------------------
function subscriptionOf(tenantId: string) {
  const tenant = state.tenants.find((t) => t.id === tenantId);
  if (!tenant) return null;
  let sub = extras.subscriptions.find((s) => s.tenantId === tenantId);
  if (!sub) {
    sub = {
      id: uid('sub'),
      tenantId,
      planCode: tenant.planCode,
      status: tenant.status === 'SUSPENDED' ? 'SUSPENDU' : 'ACTIF',
      startsAt: tenant.createdAt,
      endsAt: tenant.subscriptionEndsAt || new Date(Date.now() + 28 * 86400000).toISOString(),
      updatedAt: new Date().toISOString(),
    };
    extras.subscriptions.push(sub);
  }
  return sub;
}

route('GET', '/api/v1/app/subscription', (_req, res, _p, _b, ident) => {
  const sub = subscriptionOf(ident.tenantId);
  if (!sub) return fail(res, 404, 'Aucun abonnement');
  send(res, 200, sub);
});

function handleSubscriptionRequest(kind: 'NOUVEAU' | 'RECONDUCTION' | 'UPGRADE') {
  return (_req: http.IncomingMessage, res: http.ServerResponse, _p: Record<string, string>, body: any, ident: TokenInfo) => {
    const tenant = state.tenants.find((t) => t.id === ident.tenantId);
    const request: SubscriptionRequest = {
      id: uid('sr'),
      tenantId: ident.tenantId,
      tenantName: tenant?.name ?? '',
      planCode: (body?.planCode as PlanCode) ?? tenant?.planCode ?? 'STARTER',
      amountFCFA: Math.round(Number(body?.amountFCFA ?? 0)),
      periodLabel: String(body?.periodLabel ?? ''),
      reference: String(body?.reference ?? ''),
      status: kind,
      requestedBy: ident.email,
      createdAt: new Date().toISOString(),
    };
    extras.subscriptionRequests.unshift(request);
    persist();
    send(res, 200, { ok: true, requestId: request.id });
  };
}

route('POST', '/api/v1/app/subscription/requests', handleSubscriptionRequest('NOUVEAU'));
route('POST', '/api/v1/app/subscription/renewal-requests', handleSubscriptionRequest('RECONDUCTION'));
route('POST', '/api/v1/app/subscription/upgrade-requests', handleSubscriptionRequest('UPGRADE'));

// ---------------------------------------------------------------------------
// Support
// ---------------------------------------------------------------------------
route('GET', '/api/v1/app/support/tickets', (_req, res) => {
  send(res, 200, extras.supportTickets);
});

route('POST', '/api/v1/app/support/tickets', (_req, res, _p, body, ident) => {
  const subject = String(body?.subject ?? '').trim();
  if (!subject) return fail(res, 400, 'Sujet requis');
  const nowIso = new Date().toISOString();
  const ticket: SupportTicket = {
    id: uid('sup'),
    subject,
    description: String(body?.description ?? ''),
    category: String(body?.category ?? 'TECHNIQUE'),
    priority: String(body?.priority ?? 'NORMALE'),
    status: 'OPEN',
    createdBy: ident.email,
    createdAt: nowIso,
    updatedAt: nowIso,
  };
  extras.supportTickets.unshift(ticket);
  persist();
  send(res, 200, { ok: true, ticketId: ticket.id });
});

// ---------------------------------------------------------------------------
// Console SuperAdmin
// ---------------------------------------------------------------------------
route('GET', '/api/v1/admin/overview', (_req, res) => {
  const tenants = state.tenants.map((t) => {
    const stations = state.stations.filter((s) => s.tenantId === t.id);
    const stationIds = new Set(stations.map((s) => s.id));
    const monthlyCash = state.cashLedger
      .filter((l) => stationIds.has(l.stationId) && l.entryType === 'PAYMENT_IN')
      .reduce((s, l) => s + l.amountFCFA, 0);
    const ticketsCount = state.tickets.filter((tk) => stationIds.has(tk.stationId)).length;
    return {
      ...t,
      stationCount: stations.length,
      monthlyCashCollectedFCFA: monthlyCash,
      totalTicketsCount: ticketsCount,
    };
  });
  send(res, 200, {
    plans: state.plans,
    tenants,
    stations: state.stations,
    subscriptionPayments: state.subscriptionPayments,
    auditLogs: state.auditLogs.slice(0, 60),
    subscriptionRequests: extras.subscriptionRequests,
    supportTickets: extras.supportTickets,
  });
});

route('GET', '/api/v1/admin/tenants', (_req, res) => {
  send(res, 200, state.tenants.map((t) => ({
    ...t,
    stationCount: state.stations.filter((s) => s.tenantId === t.id).length,
    monthlyCashCollectedFCFA: 0,
    totalTicketsCount: state.tickets.filter((tk) => tk.tenantId === t.id).length,
  })));
});

route('POST', '/api/v1/admin/tenants', (_req, res, _p, body) => {
  const name = String(body?.name ?? '').trim();
  const ownerEmail = String(body?.ownerEmail ?? '').trim().toLowerCase();
  if (!name || !ownerEmail) return fail(res, 400, 'Nom et e-mail du propriétaire requis');
  const tenantId = uid('tenant');
  const stationId = uid('st');
  const tenant: Tenant = {
    id: tenantId,
    name,
    slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24) || 'entreprise',
    planCode: (body?.planCode as PlanCode) ?? 'STARTER',
    status: 'TRIAL',
    ownerEmail,
    subscriptionEndsAt: new Date(Date.now() + 28 * 86400000).toISOString(),
    createdAt: new Date().toISOString(),
  };
  state.tenants.push(tenant);
  state.stations.push({
    id: stationId,
    tenantId,
    code: 'ST-01',
    name: String(body?.initialStationName ?? 'Station Principale'),
    commune: String(body?.initialCommune ?? 'Abidjan'),
    isActive: true,
    createdAt: new Date().toISOString(),
  });
  state.bays.push({
    id: uid('bay'),
    tenantId,
    stationId,
    name: 'Baie 1',
    bayType: 'CLASSIQUE',
    status: 'LIBRE',
  });
  DEMO_USERS[ownerEmail] = { fullName: name, role: 'TENANT_ADMIN', tenantId, stationId };
  extras.members.push({
    id: uid('mb'),
    userId: uid('usr'),
    email: ownerEmail,
    fullName: name,
    role: 'TENANT_ADMIN',
    status: 'ACTIF',
    createdAt: new Date().toISOString(),
  });
  persist();
  send(res, 200, { ok: true });
});

route('PATCH', '/api/v1/admin/tenants/:id/status', (_req, res, params, body) => {
  const tenant = state.tenants.find((t) => t.id === params.id);
  if (!tenant) return fail(res, 404, 'Entreprise introuvable');
  tenant.status = (body?.status as Tenant['status']) ?? tenant.status;
  const sub = subscriptionOf(tenant.id);
  if (sub) sub.status = tenant.status === 'SUSPENDED' ? 'SUSPENDU' : 'ACTIF';
  persist();
  send(res, 200, { ok: true });
});

route('PATCH', '/api/v1/admin/tenants/:id/plan', (_req, res, params, body) => {
  const tenant = state.tenants.find((t) => t.id === params.id);
  if (!tenant) return fail(res, 404, 'Entreprise introuvable');
  const planCode = body?.planCode as PlanCode;
  if (!state.plans.some((p) => p.code === planCode)) return fail(res, 400, 'Plan inconnu');
  tenant.planCode = planCode;
  const sub = subscriptionOf(tenant.id);
  if (sub) {
    sub.planCode = planCode;
    sub.updatedAt = new Date().toISOString();
  }
  persist();
  send(res, 200, { ok: true });
});

route('GET', '/api/v1/admin/plans', (_req, res) => {
  send(res, 200, state.plans);
});

function handlePlanUpdate(_req: http.IncomingMessage, res: http.ServerResponse, params: Record<string, string>, body: any) {
  const code = params.code as PlanCode;
  const plan = state.plans.find((p) => p.code === code);
  if (!plan) return fail(res, 404, 'Plan introuvable');
  try {
    updatePlanEntitlements(
      state,
      code,
      body?.monthlyPriceFCFA !== undefined ? Number(body.monthlyPriceFCFA) : plan.monthlyPriceFCFA,
      body?.entitlements ? body.entitlements : plan.entitlements
    );
  } catch (err) {
    return fail(res, 400, (err as Error).message);
  }
  if (typeof body?.description === 'string') plan.description = body.description;
  if (typeof body?.name === 'string' && body.name.trim()) plan.name = body.name.trim();
  persist();
  send(res, 200, { ok: true });
}

route('PUT', '/api/v1/admin/plans/:code', handlePlanUpdate);
route('PATCH', '/api/v1/admin/plans/:code', handlePlanUpdate);

route('POST', '/api/v1/admin/subscription-payments', (_req, res, _p, body, ident) => {
  const payment = {
    id: uid('sp'),
    tenantId: String(body?.tenantId ?? ''),
    planCode: (body?.planCode as PlanCode) ?? 'STARTER',
    amountFCFA: Math.round(Number(body?.amountFCFA ?? 0)),
    periodLabel: String(body?.periodLabel ?? ''),
    reference: String(body?.reference ?? ''),
    recordedBy: ident.email,
    paidAt: new Date().toISOString(),
  };
  state.subscriptionPayments.unshift(payment);
  persist();
  send(res, 200, { ok: true });
});

route('GET', '/api/v1/admin/subscription-requests', (_req, res) => {
  send(res, 200, extras.subscriptionRequests);
});

route('POST', '/api/v1/admin/subscription-requests/:id/approve', (req, res, params, _b, ident) => {
  const request = extras.subscriptionRequests.find((r) => r.id === params.id);
  if (!request) return fail(res, 404, 'Demande introuvable');
  request.status = 'APPROUVE';
  request.reviewedBy = ident.email;
  request.reviewedAt = new Date().toISOString();
  const tenant = state.tenants.find((t) => t.id === request.tenantId);
  if (tenant) {
    tenant.planCode = request.planCode;
    const endsAt = new Date();
    endsAt.setMonth(endsAt.getMonth() + 1);
    tenant.subscriptionEndsAt = endsAt.toISOString();
    const sub = subscriptionOf(tenant.id);
    if (sub) {
      sub.planCode = request.planCode;
      sub.status = 'ACTIF';
      sub.endsAt = tenant.subscriptionEndsAt;
      sub.updatedAt = new Date().toISOString();
    }
  }
  if (request.amountFCFA > 0) {
    state.subscriptionPayments.unshift({
      id: uid('sp'),
      tenantId: request.tenantId,
      planCode: request.planCode,
      amountFCFA: request.amountFCFA,
      periodLabel: request.periodLabel,
      reference: request.reference,
      recordedBy: ident.email,
      paidAt: new Date().toISOString(),
    });
  }
  persist();
  send(res, 200, { ok: true });
});

route('POST', '/api/v1/admin/subscription-requests/:id/reject', (_req, res, params, body, ident) => {
  const request = extras.subscriptionRequests.find((r) => r.id === params.id);
  if (!request) return fail(res, 404, 'Demande introuvable');
  request.status = 'REFUSE';
  request.reviewedBy = ident.email;
  request.reviewedAt = new Date().toISOString();
  if (body?.reason) request.reference = `${request.reference} · Motif : ${String(body.reason)}`;
  persist();
  send(res, 200, { ok: true });
});

route('POST', '/api/v1/admin/subscriptions/:id/renew', (_req, res, params, body) => {
  const sub = extras.subscriptions.find((s) => s.id === params.id);
  if (!sub) return fail(res, 404, 'Abonnement introuvable');
  const months = Math.max(1, Math.round(Number(body?.periodMonths ?? 1)));
  const endsAt = new Date(sub.endsAt);
  endsAt.setMonth(endsAt.getMonth() + months);
  sub.endsAt = endsAt.toISOString();
  if (body?.planCode) sub.planCode = body.planCode as PlanCode;
  sub.status = 'ACTIF';
  sub.updatedAt = new Date().toISOString();
  const tenant = state.tenants.find((t) => t.id === sub.tenantId);
  if (tenant) {
    tenant.subscriptionEndsAt = sub.endsAt;
    if (body?.planCode) tenant.planCode = body.planCode as PlanCode;
  }
  persist();
  send(res, 200, { ok: true });
});

route('PATCH', '/api/v1/admin/subscriptions/:id/plan', (_req, res, params, body) => {
  const sub = extras.subscriptions.find((s) => s.id === params.id);
  if (!sub) return fail(res, 404, 'Abonnement introuvable');
  if (body?.planCode) {
    sub.planCode = body.planCode as PlanCode;
    const tenant = state.tenants.find((t) => t.id === sub.tenantId);
    if (tenant) tenant.planCode = body.planCode as PlanCode;
  }
  sub.updatedAt = new Date().toISOString();
  persist();
  send(res, 200, { ok: true });
});

route('GET', '/api/v1/admin/support/tickets', (_req, res) => {
  send(res, 200, extras.supportTickets);
});

route('POST', '/api/v1/admin/support/tickets/:id/messages', (_req, res, params, body, ident) => {
  const ticket = extras.supportTickets.find((t) => t.id === params.id);
  if (!ticket) return fail(res, 404, 'Ticket introuvable');
  const message = String(body?.message ?? '').trim();
  if (!message) return fail(res, 400, 'Message requis');
  ticket.updatedAt = new Date().toISOString();
  if (ticket.status === 'OPEN') ticket.status = 'IN_PROGRESS';
  persist();
  send(res, 200, { ok: true, messageId: uid('msg') });
});

// ---------------------------------------------------------------------------
// Serveur HTTP
// ---------------------------------------------------------------------------
const PORT = Number(process.env.PORT || 8080);

const server = http.createServer(async (req, res) => {
  const url = (req.url ?? '/').split('?')[0];
  const method = req.method ?? 'GET';

  if (method === 'OPTIONS') {
    return send(res, 204, {});
  }

  const match = routes
    .filter((r) => r.method === method)
    .map((r) => ({ r, m: r.pattern.exec(url) }))
    .find((entry) => entry.m);
  if (!match) {
    return fail(res, 404, `Route inconnue : ${method} ${url}`);
  }

  const { r, m } = match;
  const params: Record<string, string> = {};
  r.keys.forEach((key, i) => (params[key] = decodeURIComponent(m![i + 1])));

  let ident: TokenInfo | null = null;
  if (!r.open) {
    ident = identOf(req);
    if (!ident) return fail(res, 401, 'Session expirée ou absente');
  }

  const body = method === 'GET' || method === 'HEAD' ? {} : await readBody(req);
  try {
    await r.handler(req, res, params, body, ident as TokenInfo);
  } catch (err) {
    console.error(`[${method} ${url}]`, err);
    if (!res.headersSent) fail(res, 500, (err as Error).message || 'Erreur interne du serveur démo');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`✓ API démo WashPilot démarrée sur http://0.0.0.0:${PORT}`);
  console.log(`  Auth: n'importe quel e-mail/mot de passe (comptes démo: gerant@lagunesclean.ci, superadmin@washflow.ci, …)`);
  console.log(`  État: ${path.relative(process.cwd(), process.env.ERP_DATA_FILE || '.data/washflow-v2-state.json')}`);
});
