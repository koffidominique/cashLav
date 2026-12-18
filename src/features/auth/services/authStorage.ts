import type { UserRole } from "../../../types/erp.ts";
import type { AuthSession } from "../types.ts";

const KEY = "ivoirewash_auth_session";
const APP_ROLES: readonly UserRole[] = [
  "SUPERADMIN",
  "OWNER",
  "MANAGER",
  "TENANT_ADMIN",
  "STATION_MANAGER",
  "CASHIER",
];

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAuthSession(value: unknown): value is AuthSession {
  return (
    isRecord(value) &&
    typeof value.accessToken === "string" &&
    value.accessToken.length > 0 &&
    typeof value.refreshToken === "string" &&
    value.refreshToken.length > 0 &&
    typeof value.expiresAt === "number" &&
    Number.isFinite(value.expiresAt) &&
    typeof value.email === "string" &&
    typeof value.tenantId === "string" &&
    typeof value.stationId === "string" &&
    typeof value.actorRole === "string" &&
    APP_ROLES.includes(value.actorRole as UserRole)
  );
}

export async function responseJSON(
  response: Response,
): Promise<Record<string, unknown>> {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType && !contentType.includes("json")) {
    throw new Error(
      "La route Auth ne renvoie pas de JSON. Vérifiez le proxy /api et le backend.",
    );
  }
  try {
    const value: unknown = await response.json();
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

export function responseError(
  data: Record<string, unknown>,
  fallback: string,
): Error {
  return new Error(
    typeof data.error === "string" && data.error.trim() ? data.error : fallback,
  );
}

export function storedAuth(): AuthSession | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isAuthSession(parsed)) return parsed;
    sessionStorage.removeItem(KEY);
  } catch {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      // Storage can be disabled by the browser's privacy settings.
    }
  }
  return null;
}

export function saveAuth(session: AuthSession): void {
  if (!isAuthSession(session)) throw new Error("Réponse de session invalide");
  sessionStorage.setItem(KEY, JSON.stringify(session));
}

export function clearAuth(): void {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    // Ignore storage failures during sign-out.
  }
  try {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith("washflow_workspace_cache_v2_")) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // Ignore storage failures during sign-out.
  }
}

export function hasPendingAuthCallback(): boolean {
  if (typeof window === "undefined") return false;
  const fragment = new URLSearchParams(
    window.location.hash.startsWith("#")
      ? window.location.hash.slice(1)
      : window.location.hash,
  );
  const query = new URLSearchParams(window.location.search);
  return [
    "access_token",
    "refresh_token",
    "error",
    "error_description",
    "type",
  ].some((key) => fragment.has(key) || query.has(key));
}
