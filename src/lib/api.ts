import type {
  AdminPlan,
  AnalyticsOverview,
  AttendanceState,
  BayStatus,
  CashClosuresHistoryResponse,
  CashDenominationCount,
  BusinessVehicleCategory,
  Customer,
  ExpenseCategory,
  LeaveType,
  Member,
  MemberPermission,
  Permission,
  PlanCode,
  PlanEntitlements,
  Role,
  ShiftType,
  SubscriptionInfo,
  SmsGatewayProvider,
  SmsMessageLog,
  Service,
  SuperAdminOverview,
  SuperAdminTenant,
  SupportTicket,
  SubscriptionRequest,
  TenantStatus,
  TicketStatus,
  UserRole,
  Vehicle,
  VehicleCategory,
  WashOrder,
  WasherRotationGroup,
  WasherStatus,
  WasherTeamRole,
  WorkspaceSnapshot,
} from '../types/erp.ts';
import { refreshAuth, storedAuth } from './auth.ts';

export interface SessionContext {
  tenantId: string;
  stationId: string;
  actorRole: UserRole;
  actorEmail: string;
  authMode?: 'demo' | 'supabase';
}

const CACHE_KEY_PREFIX = 'washflow_workspace_cache_v2_';
function cacheKey(tenantId:string,stationId:string):string { const email=storedAuth()?.email; return `${CACHE_KEY_PREFIX}${tenantId}_${stationId}${email ? `_secure_${email}` : ''}`; }

export function getCachedWorkspace(tenantId: string, stationId: string): WorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(cacheKey(tenantId,stationId));
    return raw ? (JSON.parse(raw) as WorkspaceSnapshot) : null;
  } catch {
    return null;
  }
}

export function setCachedWorkspace(snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(
      cacheKey(snapshot.tenant.id,snapshot.activeStationId),
      JSON.stringify(snapshot)
    );
  } catch {
    // ignore storage quota errors
  }
}

export function generateIdempotencyKey(prefix: string): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

async function request<T>(
  url: string,
  ctx: SessionContext,
  options: {
    method?: string;
    body?: unknown;
    idempotencyKey?: string;
    requireOnline?: boolean;
  } = {}
): Promise<T> {
  if (options.requireOnline && typeof navigator !== 'undefined' && !navigator.onLine) {
    throw new Error(
      'Connexion réseau interrompue : les écritures financières et commandes sont bloquées hors-ligne pour éviter tout doublon ou faux reçu.'
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'x-tenant-id': ctx.tenantId,
    'x-station-id': ctx.stationId,
  };
  const auth = storedAuth();
  if (auth?.accessToken) headers.Authorization = `Bearer ${auth.accessToken}`;
  if (ctx.authMode !== 'supabase' && !auth?.accessToken) {
    headers['x-actor-role'] = ctx.actorRole;
    headers['x-actor-email'] = ctx.actorEmail;
  }
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const fetchOptions = { method: options.method ?? 'GET', headers, body: options.body !== undefined ? JSON.stringify(options.body) : undefined };
  let res = await fetch(url, fetchOptions);
  if (res.status === 401 && auth?.refreshToken) {
    const refreshed = await refreshAuth();
    if (refreshed) { headers.Authorization = `Bearer ${refreshed.accessToken}`; res = await fetch(url, fetchOptions); }
    else window.dispatchEvent(new Event('ivoirewash-auth-expired'));
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      (data as { error?: string }).error || `Erreur serveur (${res.status})`,
      res.status
    );
  }
  return data as T;
}

export async function fetchWorkspace(ctx: SessionContext): Promise<WorkspaceSnapshot> {
  const qs = ctx.stationId ? `?stationId=${encodeURIComponent(ctx.stationId)}` : '';
  const snapshot = await request<WorkspaceSnapshot>(`/api/v1/app/workspace${qs}`, ctx);
  setCachedWorkspace(snapshot);
  return snapshot;
}

export async function fetchAnalyticsOverview(
  ctx: SessionContext,
  stationScope: string | 'ALL',
  period: 'today' | '7d' | '30d'
): Promise<AnalyticsOverview> {
  return request<AnalyticsOverview>(
    `/api/v1/app/analytics/overview?stationId=${encodeURIComponent(stationScope)}&period=${period}`,
    ctx
  );
}

export async function createStation(
  ctx: SessionContext,
  payload: { name: string; commune: string; code?: string }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/stations', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function createOrder(
  ctx: SessionContext,
  payload: {
    licensePlate: string;
    vehicleModel: string;
    category: VehicleCategory;
    clientName: string;
    clientPhone: string;
    packageId: string;
    extraOptionIds: string[];
    bayId?: string;
    washerId?: string;
  },
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/orders', ctx, {
    method: 'POST',
    body: payload,
    idempotencyKey,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateOrderStatus(
  ctx: SessionContext,
  ticketId: string,
  payload: { status: TicketStatus; bayId?: string; washerId?: string; cancelReason?: string }
): Promise<{ workspace: WorkspaceSnapshot; smsLog?: SmsMessageLog | null }> {
  const res = await request<{ workspace: WorkspaceSnapshot; smsLog?: SmsMessageLog | null }>(
    `/api/v1/app/orders/${ticketId}/status`,
    ctx,
    { method: 'PATCH', body: payload, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res;
}

export async function recordCashPayment(
  ctx: SessionContext,
  payload: { ticketId: string; cashReceivedFCFA: number },
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/cash/payments', ctx, {
    method: 'POST',
    body: payload,
    idempotencyKey,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function recordCompensatingRefund(
  ctx: SessionContext,
  payload: { parentEntryId: string; amountFCFA: number; reason: string },
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/cash/refunds', ctx, {
    method: 'POST',
    body: payload,
    idempotencyKey,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function openCashRegister(
  ctx: SessionContext,
  openingFloatFCFA: number,
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/cash/open', ctx, {
    method: 'POST',
    body: { openingFloatFCFA },
    idempotencyKey,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function addCashExpense(
  ctx: SessionContext,
  payload: {
    category: ExpenseCategory;
    description: string;
    amountFCFA: number;
    washerId?: string;
  },
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/cash/expenses', ctx, {
    method: 'POST',
    body: payload,
    idempotencyKey,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function recordWasherPayouts(
  ctx: SessionContext,
  payload: {
    payouts: Array<{
      washerId: string;
      commissionSettledFCFA: number;
      tipFromDrawerFCFA: number;
      label?: string;
    }>;
    note?: string;
  },
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/cash/washer-payouts', ctx, {
    method: 'POST',
    body: payload,
    idempotencyKey,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function closeCashRegister(
  ctx: SessionContext,
  payload: { countedCashFCFA?: number; denominations?: CashDenominationCount },
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/cash/close', ctx, {
    method: 'POST',
    body: payload,
    idempotencyKey,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function fetchCashClosuresHistory(
  ctx: SessionContext,
  params: {
    stationId: string | 'ALL';
    dateFrom?: string;
    dateTo?: string;
    status?: 'ALL' | 'CLOTUREE' | 'OUVERTE';
    onlyVariance?: boolean;
  }
): Promise<CashClosuresHistoryResponse> {
  const sp = new URLSearchParams();
  sp.set('stationId', params.stationId);
  if (params.dateFrom) sp.set('dateFrom', params.dateFrom);
  if (params.dateTo) sp.set('dateTo', params.dateTo);
  if (params.status) sp.set('status', params.status);
  if (params.onlyVariance) sp.set('onlyVariance', 'true');
  return request<CashClosuresHistoryResponse>(
    `/api/v1/app/cash/closures-history?${sp.toString()}`,
    ctx
  );
}

export async function updateBayStatus(
  ctx: SessionContext,
  bayId: string,
  status: BayStatus
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(`/api/v1/app/bays/${bayId}`, ctx, {
    method: 'PATCH',
    body: { status },
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function createWasher(
  ctx: SessionContext,
  payload: {
    fullName: string;
    phone: string;
    specialty: string;
    teamRole?: WasherTeamRole;
    rotationGroup?: WasherRotationGroup;
  }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/washers', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateWasherStatus(
  ctx: SessionContext,
  washerId: string,
  status: WasherStatus
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/washers/${washerId}/status`,
    ctx,
    { method: 'PATCH', body: { status }, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateWasherRole(
  ctx: SessionContext,
  washerId: string,
  payload: { teamRole?: WasherTeamRole; rotationGroup?: WasherRotationGroup }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/washers/${washerId}/role`,
    ctx,
    { method: 'PATCH', body: payload, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateSmsGatewayConfig(
  ctx: SessionContext,
  payload: {
    enabled?: boolean;
    provider?: SmsGatewayProvider;
    senderId?: string;
    templateText?: string;
    costPerSmsFCFA?: number;
    simulateFailureRatePercent?: number;
  }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/sms/config', ctx, {
    method: 'PUT',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function sendSmsNotification(
  ctx: SessionContext,
  payload: {
    ticketId?: string;
    recipientPhone?: string;
    clientName?: string;
    customMessage?: string;
    triggerType?: 'MANUAL_RESEND' | 'GATEWAY_TEST';
  }
): Promise<{ workspace: WorkspaceSnapshot; smsLog: SmsMessageLog }> {
  const res = await request<{ workspace: WorkspaceSnapshot; smsLog: SmsMessageLog }>(
    '/api/v1/app/sms/send',
    ctx,
    { method: 'POST', body: payload, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res;
}

export async function upsertWeeklyShift(
  ctx: SessionContext,
  payload: {
    washerId: string;
    dateISO: string;
    shiftType: ShiftType;
    attendance?: AttendanceState;
    checkInTime?: string;
    note?: string;
  }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/planning/shifts', ctx, {
    method: 'PUT',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function generateWeeklyRotation(
  ctx: SessionContext,
  payload: { weekStartISO: string; mode: 'MATIN_SOIR_ALTERNE' | 'EQUIPE_CONTINU' }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/planning/rotate', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function createStaffLeave(
  ctx: SessionContext,
  payload: {
    washerId: string;
    leaveType: LeaveType;
    startDateISO: string;
    endDateISO: string;
    reason: string;
  }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/planning/leaves', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function reviewStaffLeave(
  ctx: SessionContext,
  leaveId: string,
  status: 'APPROUVE' | 'REFUSE'
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/planning/leaves/${leaveId}`,
    ctx,
    { method: 'PATCH', body: { status }, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function restockInventoryItem(
  ctx: SessionContext,
  itemId: string,
  payload: { quantityAdded: number; recordCashExpense: boolean },
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/inventory/${itemId}/restock`,
    ctx,
    { method: 'POST', body: payload, idempotencyKey, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function consumeInventoryItem(
  ctx: SessionContext,
  itemId: string,
  payload: { quantityUsed: number; reason?: string }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/inventory/${itemId}/consume`,
    ctx,
    { method: 'POST', body: payload, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateInventoryThreshold(
  ctx: SessionContext,
  itemId: string,
  payload: { minThreshold: number }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/app/inventory/${itemId}/threshold`,
    ctx,
    { method: 'PATCH', body: payload, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateCompanyStationSettings(
  ctx: SessionContext,
  payload: {
    tenantName?: string;
    ownerEmail?: string;
    stationName?: string;
    stationCode?: string;
    commune?: string;
    phone?: string;
    receiptFooter?: string;
    defaultOpeningFloatFCFA?: number;
  }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/settings/company', ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function createStationBay(
  ctx: SessionContext,
  payload: { name: string; bayType: string }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/settings/bays', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateStationBayConfig(
  ctx: SessionContext,
  bayId: string,
  payload: { name: string; bayType: string }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(`/api/v1/app/settings/bays/${bayId}`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateTariffsSettings(
  ctx: SessionContext,
  payload: {
    packages: Array<{
      id: string;
      durationMinutes: number;
      commissionRatePercent: number;
      pricesFCFA: Record<VehicleCategory, number>;
    }>;
    options: Array<{ id: string; priceFCFA: number }>;
  }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/app/settings/tariffs', ctx, {
    method: 'PUT',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function resetDemoData(ctx: SessionContext): Promise<void> {
  await request<{ ok: boolean }>('/api/v1/app/reset-demo', ctx, {
    method: 'POST',
    requireOnline: true,
  });
}

// SuperAdmin APIs
export async function fetchSuperAdminOverview(ctx: SessionContext): Promise<SuperAdminOverview> {
  return request<SuperAdminOverview>('/api/v1/admin/overview', ctx);
}

export async function updatePlanConfig(
  ctx: SessionContext,
  code: PlanCode,
  payload: { monthlyPriceFCFA: number; entitlements: PlanEntitlements }
): Promise<void> {
  await request(`/api/v1/admin/plans/${code}`, ctx, {
    method: 'PUT',
    body: payload,
    requireOnline: true,
  });
}

export async function createTenantAdmin(
  ctx: SessionContext,
  payload: {
    name: string;
    ownerEmail: string;
    planCode: PlanCode;
    initialStationName: string;
    initialCommune: string;
  }
): Promise<void> {
  await request('/api/v1/admin/tenants', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function setTenantStatus(
  ctx: SessionContext,
  tenantId: string,
  status: TenantStatus
): Promise<void> {
  await request(`/api/v1/admin/tenants/${tenantId}/status`, ctx, {
    method: 'PATCH',
    body: { status },
    requireOnline: true,
  });
}

export async function setTenantPlan(
  ctx: SessionContext,
  tenantId: string,
  planCode: PlanCode
): Promise<void> {
  await request(`/api/v1/admin/tenants/${tenantId}/plan`, ctx, {
    method: 'PATCH',
    body: { planCode },
    requireOnline: true,
  });
}

export async function recordSubscriptionPayment(
  ctx: SessionContext,
  payload: {
    tenantId: string;
    planCode: PlanCode;
    amountFCFA: number;
    periodLabel: string;
    reference: string;
  }
): Promise<void> {
  await request('/api/v1/admin/subscription-payments', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

// ---------- RBAC: membres ----------
export async function listMembers(ctx: SessionContext): Promise<Member[]> {
  return request<Member[]>('/api/v1/app/members', ctx);
}

export async function createMember(ctx: SessionContext, payload: { userId: string; role: string; status?: string }): Promise<{ ok: boolean; memberId: string }> {
  return request<{ ok: boolean; memberId: string }>('/api/v1/app/members', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function updateMember(ctx: SessionContext, id: string, payload: { role?: string; status?: string }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/members/${id}`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
}

export async function getMemberPermissions(ctx: SessionContext, id: string): Promise<MemberPermission[]> {
  return request<MemberPermission[]>(`/api/v1/app/members/${id}/permissions`, ctx);
}

export async function updateMemberPermissions(ctx: SessionContext, id: string, payload: { permissions: Record<string, boolean> }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/members/${id}/permissions`, ctx, {
    method: 'PUT',
    body: payload,
    requireOnline: true,
  });
}

// ---------- RBAC: permissions ----------
export async function listPermissions(ctx: SessionContext): Promise<Permission[]> {
  return request<Permission[]>('/api/v1/app/permissions', ctx);
}

// ---------- RBAC: rôles ----------
export async function listRoles(ctx: SessionContext): Promise<Role[]> {
  return request<Role[]>('/api/v1/app/roles', ctx);
}

export async function createRole(ctx: SessionContext, payload: { name: string; slug: string; description?: string }): Promise<{ ok: boolean; roleId: string }> {
  return request<{ ok: boolean; roleId: string }>('/api/v1/app/roles', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

// ---------- Catégories de véhicules ----------
export async function listVehicleCategories(ctx: SessionContext): Promise<BusinessVehicleCategory[]> {
  return request<BusinessVehicleCategory[]>('/api/v1/app/vehicle-categories', ctx);
}

export async function createVehicleCategory(ctx: SessionContext, payload: { name: string; slug: string; description?: string; displayOrder?: number }): Promise<{ ok: boolean; id: string }> {
  return request<{ ok: boolean; id: string }>('/api/v1/app/vehicle-categories', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function updateVehicleCategory(ctx: SessionContext, id: string, payload: { name?: string; description?: string; displayOrder?: number; isActive?: boolean }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/vehicle-categories/${id}`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
}

// ---------- Prestations ----------
export async function listServices(ctx: SessionContext): Promise<Service[]> {
  return request<Service[]>('/api/v1/app/services', ctx);
}

export async function createService(ctx: SessionContext, payload: { categoryId?: string; name: string; description?: string; durationMinutes?: number; commissionRate?: number; shampooMl?: number; waxMl?: number; rimCleanerMl?: number; displayOrder?: number }): Promise<{ ok: boolean; id: string }> {
  return request<{ ok: boolean; id: string }>('/api/v1/app/services', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function updateService(ctx: SessionContext, id: string, payload: { name?: string; description?: string; durationMinutes?: number; commissionRate?: number; shampooMl?: number; waxMl?: number; rimCleanerMl?: number; displayOrder?: number; isActive?: boolean }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/services/${id}`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
}

// ---------- Clients ----------
export async function listCustomers(ctx: SessionContext): Promise<Customer[]> {
  return request<Customer[]>('/api/v1/app/customers', ctx);
}

export async function createCustomer(ctx: SessionContext, payload: { name: string; phone: string; email?: string; address?: string; vehiclePlate?: string; vehicleModel?: string; category?: string }): Promise<{ ok: boolean; id: string }> {
  return request<{ ok: boolean; id: string }>('/api/v1/app/customers', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function updateCustomer(ctx: SessionContext, id: string, payload: { name?: string; phone?: string; email?: string; address?: string; vehiclePlate?: string; vehicleModel?: string; category?: string }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/customers/${id}`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
}

// ---------- Véhicules ----------
export async function listVehicles(ctx: SessionContext): Promise<Vehicle[]> {
  return request<Vehicle[]>('/api/v1/app/vehicles', ctx);
}

export async function createVehicle(ctx: SessionContext, payload: { customerId?: string; licensePlate: string; model: string; categoryId?: string }): Promise<{ ok: boolean; id: string }> {
  return request<{ ok: boolean; id: string }>('/api/v1/app/vehicles', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function updateVehicle(ctx: SessionContext, id: string, payload: { licensePlate?: string; model?: string; categoryId?: string; isActive?: boolean }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/vehicles/${id}`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
}

// ---------- Commandes de lavage ----------
export async function listWashOrders(ctx: SessionContext): Promise<WashOrder[]> {
  return request<WashOrder[]>('/api/v1/app/wash-orders', ctx);
}

export async function createWashOrder(ctx: SessionContext, payload: { customerId?: string; vehicleId?: string; licensePlate: string; vehicleModel: string; category: string; serviceId?: string; basePriceFCFA: number; optionsPriceFCFA?: number; discountFCFA?: number }): Promise<{ ok: boolean; id: string; orderNumber: string; totalFCFA: number }> {
  return request<{ ok: boolean; id: string; orderNumber: string; totalFCFA: number }>('/api/v1/app/wash-orders', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function updateWashOrder(ctx: SessionContext, id: string, payload: { status?: TicketStatus; bayId?: string; washerId?: string }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/app/wash-orders/${id}`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
}

// ---------- Abonnement client ----------
export async function getSubscription(ctx: SessionContext): Promise<SubscriptionInfo> {
  return request<SubscriptionInfo>('/api/v1/app/subscription', ctx);
}

export async function createSubscriptionRequest(ctx: SessionContext, payload: { planCode: PlanCode; amountFCFA: number; periodLabel: string; reference: string }): Promise<{ ok: boolean; requestId: string }> {
  return request<{ ok: boolean; requestId: string }>('/api/v1/app/subscription/requests', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function createSubscriptionRenewalRequest(ctx: SessionContext, payload: { planCode: PlanCode; amountFCFA: number; periodLabel: string; reference: string }): Promise<{ ok: boolean; requestId: string }> {
  return request<{ ok: boolean; requestId: string }>('/api/v1/app/subscription/renewal-requests', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function createSubscriptionUpgradeRequest(ctx: SessionContext, payload: { planCode: PlanCode; amountFCFA: number; periodLabel: string; reference: string }): Promise<{ ok: boolean; requestId: string }> {
  return request<{ ok: boolean; requestId: string }>('/api/v1/app/subscription/upgrade-requests', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

// ---------- SuperAdmin ----------
export async function adminListTenants(ctx: SessionContext): Promise<SuperAdminTenant[]> {
  return request<SuperAdminTenant[]>('/api/v1/admin/tenants', ctx);
}

export async function adminListPlans(ctx: SessionContext): Promise<AdminPlan[]> {
  return request<AdminPlan[]>('/api/v1/admin/plans', ctx);
}

export async function adminUpdatePlan(ctx: SessionContext, planCode: PlanCode, payload: { monthlyPriceFCFA: number }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/admin/plans/${planCode}`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
}

export async function adminListSubscriptionRequests(ctx: SessionContext): Promise<SubscriptionRequest[]> {
  return request<SubscriptionRequest[]>('/api/v1/admin/subscription-requests', ctx);
}

export async function adminApproveSubscriptionRequest(ctx: SessionContext, id: string): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/admin/subscription-requests/${id}/approve`, ctx, {
    method: 'POST',
    requireOnline: true,
  });
}

export async function adminRejectSubscriptionRequest(ctx: SessionContext, id: string, payload: { reason?: string }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/admin/subscription-requests/${id}/reject`, ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function adminRenewSubscription(ctx: SessionContext, id: string, payload?: { planCode?: PlanCode; periodMonths?: number }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/admin/subscriptions/${id}/renew`, ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function adminChangeSubscriptionPlan(ctx: SessionContext, id: string, payload: { planCode: PlanCode }): Promise<{ ok: boolean }> {
  return request<{ ok: boolean }>(`/api/v1/admin/subscriptions/${id}/plan`, ctx, {
    method: 'PATCH',
    body: payload,
    requireOnline: true,
  });
}

// ---------- Support ----------
export async function createSupportTicket(ctx: SessionContext, payload: { subject: string; description: string; category: string; priority?: string }): Promise<{ ok: boolean; ticketId: string }> {
  return request<{ ok: boolean; ticketId: string }>('/api/v1/app/support/tickets', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}

export async function listSupportTickets(ctx: SessionContext): Promise<SupportTicket[]> {
  return request<SupportTicket[]>('/api/v1/app/support/tickets', ctx);
}

export async function adminListSupportTickets(ctx: SessionContext): Promise<SupportTicket[]> {
  return request<SupportTicket[]>('/api/v1/admin/support/tickets', ctx);
}

export async function adminAddSupportMessage(ctx: SessionContext, ticketId: string, payload: { message: string; senderRole: string }): Promise<{ ok: boolean; messageId: string }> {
  return request<{ ok: boolean; messageId: string }>(`/api/v1/admin/support/tickets/${ticketId}/messages`, ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}
