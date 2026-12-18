import { storedAuth, refreshAuth } from "../auth.ts";
import type { WorkspaceSnapshot, SessionContext } from "../../types/erp.ts";

const CACHE_KEY_PREFIX = "washflow_workspace_cache_v2_";
const WORKSPACE_ARRAY_FIELDS = [
  "stations",
  "bays",
  "packages",
  "options",
  "washers",
  "tickets",
  "cashSessions",
  "cashLedger",
  "inventory",
  "customers",
  "smsLogs",
  "weeklyShifts",
  "leaveRequests",
] as const;

const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
const CACHE_STORED_AT = "storedAt";

function cacheKey(tenantId: string, stationId: string): string {
  const email = storedAuth()?.email;
  return `${CACHE_KEY_PREFIX}${tenantId}_${stationId}${email ? `_secure_${email}` : ""}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isWorkspaceSnapshot(
  value: unknown,
): value is WorkspaceSnapshot {
  if (!isRecord(value) || !isRecord(value.tenant) || !isRecord(value.plan))
    return false;
  if (
    typeof value.tenant.id !== "string" ||
    typeof value.tenant.name !== "string" ||
    typeof value.tenant.status !== "string" ||
    typeof value.plan.name !== "string" ||
    !isRecord(value.plan.entitlements) ||
    typeof value.activeStationId !== "string" ||
    !(isRecord(value.smsConfig) || (isRecord(value.access) && value.access.version === 1 && Array.isArray(value.access.redacted) && value.access.redacted.includes('sms') && value.smsConfig === null))
  ) {
    return false;
  }
  if (value.access !== undefined) {
    if (!isRecord(value.access) || value.access.version !== 1 || typeof value.access.stationsComplete !== 'boolean' || !Array.isArray(value.access.redacted)) return false;
    const valid = ['tickets', 'catalog', 'washers', 'cash', 'inventory', 'planning', 'sms', 'customers'];
    if (value.access.redacted.some((domain: unknown) => typeof domain !== 'string' || !valid.includes(domain))) return false;
    const maskedFields: Record<string, string[]> = {
      tickets: ['tickets', 'bays'], catalog: ['packages', 'options'], washers: ['washers'],
      cash: ['cashSessions', 'cashLedger'], inventory: ['inventory'], customers: ['customers'],
      sms: ['smsLogs'], planning: ['weeklyShifts', 'leaveRequests'],
    };
    if (value.access.redacted.some((domain: string) => maskedFields[domain]?.some(field => !Array.isArray(value[field]) || (value[field] as unknown[]).length !== 0))) return false;
    if (value.access.redacted.includes('sms') && value.smsConfig !== null) return false;
  }
  return WORKSPACE_ARRAY_FIELDS.every((field) => Array.isArray(value[field]));
}

export function getCachedWorkspace(
  tenantId: string,
  stationId: string,
): WorkspaceSnapshot | null {
  const key = cacheKey(tenantId, stationId);
  try {
    if (storedAuth()?.accessToken) { localStorage.removeItem(key); return null; }
    const raw = localStorage.getItem(key);
    if (!raw) return null;

    const cached: unknown = JSON.parse(raw);
    const rec = cached as Record<string, unknown> | null;
    if (
      isWorkspaceSnapshot(cached) &&
      typeof rec?.[CACHE_STORED_AT] === "number" &&
      Date.now() - (rec[CACHE_STORED_AT] as number) < CACHE_TTL_MS
    ) {
      return cached;
    }

    localStorage.removeItem(key);
    return null;
  } catch {
    return null;
  }
}

export function setCachedWorkspace(
  tenantId: string,
  stationId: string,
  snapshot: WorkspaceSnapshot,
): void {
  const key = cacheKey(tenantId, stationId);
  if (storedAuth()?.accessToken) { localStorage.removeItem(key); return; }
  const rec = { ...snapshot, [CACHE_STORED_AT]: Date.now() };
  localStorage.setItem(key, JSON.stringify(rec));
}

export function clearWorkspaceCache(
  tenantId: string,
  stationId: string,
): void {
  const key = cacheKey(tenantId, stationId);
  localStorage.removeItem(key);
}

export function generateIdempotencyKey(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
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
  } = {},
): Promise<T> {
  if (
    options.requireOnline &&
    typeof navigator !== "undefined" &&
    !navigator.onLine
  ) {
    throw new Error(
      "Connexion réseau interrompue : les écritures financières et commandes sont bloquées hors-ligne pour éviter tout doublon ou faux reçu.",
    );
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "x-tenant-id": ctx.tenantId,
    "x-station-id": ctx.stationId,
  };
  const auth = storedAuth();
  if (auth?.accessToken) headers.Authorization = `Bearer ${auth.accessToken}`;
  if (!auth?.accessToken) {
    headers["x-actor-role"] = ctx.actorRole;
    headers["x-actor-email"] = ctx.actorEmail;
  }
  if (options.idempotencyKey) {
    headers["Idempotency-Key"] = options.idempotencyKey;
  }

  const fetchOptions = {
    method: options.method ?? "GET",
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  };

  let response: Response;
  try {
    response = await fetch(url, fetchOptions);
  } catch (e) {
    throw new ApiError("Erreur réseau : impossible de joindre le serveur.", 0);
  }

  if (!response.ok) {
    const text = await response.text().catch(() => "");
    throw new ApiError(
      text || `HTTP ${response.status}: ${response.statusText}`,
      response.status,
    );
  }

  if (response.status === 204) return undefined as T;

  return response.json() as Promise<T>;
}

export { request, cacheKey };