import type {
  AnalyticsOverview,
  BayStatus,
  CashDenominationCount,
  ExpenseCategory,
  PlanCode,
  PlanEntitlements,
  SuperAdminOverview,
  TenantStatus,
  TicketStatus,
  UserRole,
  VehicleCategory,
  WasherStatus,
  WorkspaceSnapshot,
} from '../types/erp.ts';

export interface SessionContext {
  tenantId: string;
  stationId: string;
  actorRole: UserRole;
  actorEmail: string;
}

const CACHE_KEY_PREFIX = 'washflow_workspace_cache_v2_';

export function getCachedWorkspace(tenantId: string, stationId: string): WorkspaceSnapshot | null {
  try {
    const raw = localStorage.getItem(`${CACHE_KEY_PREFIX}${tenantId}_${stationId}`);
    return raw ? (JSON.parse(raw) as WorkspaceSnapshot) : null;
  } catch {
    return null;
  }
}

export function setCachedWorkspace(snapshot: WorkspaceSnapshot): void {
  try {
    localStorage.setItem(
      `${CACHE_KEY_PREFIX}${snapshot.tenant.id}_${snapshot.activeStationId}`,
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
    'x-actor-role': ctx.actorRole,
    'x-actor-email': ctx.actorEmail,
  };
  if (options.idempotencyKey) {
    headers['Idempotency-Key'] = options.idempotencyKey;
  }

  const res = await fetch(url, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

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
  const snapshot = await request<WorkspaceSnapshot>(`/api/v1/workspace${qs}`, ctx);
  setCachedWorkspace(snapshot);
  return snapshot;
}

export async function fetchAnalyticsOverview(
  ctx: SessionContext,
  stationScope: string | 'ALL',
  period: 'today' | '7d' | '30d'
): Promise<AnalyticsOverview> {
  return request<AnalyticsOverview>(
    `/api/v1/analytics/overview?stationId=${encodeURIComponent(stationScope)}&period=${period}`,
    ctx
  );
}

export async function createStation(
  ctx: SessionContext,
  payload: { name: string; commune: string; code?: string }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/stations', ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/orders', ctx, {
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
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(
    `/api/v1/orders/${ticketId}/status`,
    ctx,
    { method: 'PATCH', body: payload, requireOnline: true }
  );
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function recordCashPayment(
  ctx: SessionContext,
  payload: { ticketId: string; cashReceivedFCFA: number },
  idempotencyKey: string
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/cash/payments', ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/cash/refunds', ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/cash/open', ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/cash/expenses', ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/cash/washer-payouts', ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/cash/close', ctx, {
    method: 'POST',
    body: payload,
    idempotencyKey,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function updateBayStatus(
  ctx: SessionContext,
  bayId: string,
  status: BayStatus
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>(`/api/v1/bays/${bayId}`, ctx, {
    method: 'PATCH',
    body: { status },
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function createWasher(
  ctx: SessionContext,
  payload: { fullName: string; phone: string; specialty: string }
): Promise<WorkspaceSnapshot> {
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/washers', ctx, {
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
    `/api/v1/washers/${washerId}/status`,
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
    `/api/v1/inventory/${itemId}/restock`,
    ctx,
    { method: 'POST', body: payload, idempotencyKey, requireOnline: true }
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/settings/company', ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/settings/bays', ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>(`/api/v1/settings/bays/${bayId}`, ctx, {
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
  const res = await request<{ workspace: WorkspaceSnapshot }>('/api/v1/settings/tariffs', ctx, {
    method: 'PUT',
    body: payload,
    requireOnline: true,
  });
  setCachedWorkspace(res.workspace);
  return res.workspace;
}

export async function resetDemoData(ctx: SessionContext): Promise<void> {
  await request<{ ok: boolean }>('/api/v1/reset-demo', ctx, {
    method: 'POST',
    requireOnline: true,
  });
}

// SuperAdmin APIs
export async function fetchSuperAdminOverview(ctx: SessionContext): Promise<SuperAdminOverview> {
  return request<SuperAdminOverview>('/api/v1/superadmin/overview', ctx);
}

export async function updatePlanConfig(
  ctx: SessionContext,
  code: PlanCode,
  payload: { monthlyPriceFCFA: number; entitlements: PlanEntitlements }
): Promise<void> {
  await request(`/api/v1/superadmin/plans/${code}`, ctx, {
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
  await request('/api/v1/superadmin/tenants', ctx, {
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
  await request(`/api/v1/superadmin/tenants/${tenantId}/status`, ctx, {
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
  await request(`/api/v1/superadmin/tenants/${tenantId}/plan`, ctx, {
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
  await request('/api/v1/superadmin/subscription-payments', ctx, {
    method: 'POST',
    body: payload,
    requireOnline: true,
  });
}
