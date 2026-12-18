import type { UserRole } from "../../../types/erp.ts";
import type { AuthSession } from "../types.ts";
import {
  clearAuth,
  isAuthSession,
  isRecord,
  responseJSON,
  saveAuth,
  storedAuth,
} from "./authStorage.ts";

let refreshInFlight: Promise<AuthSession | null> | null = null;

export function refreshAuth(): Promise<AuthSession | null> {
  if (refreshInFlight) return refreshInFlight;
  const old = storedAuth();
  if (!old?.refreshToken) return Promise.resolve(null);

  refreshInFlight = (async () => {
    try {
      const response = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: old.refreshToken }),
      });
      const data = await responseJSON(response);
      if (!response.ok || !isAuthSession(data.session)) {
        if (!response.ok && storedAuth()?.refreshToken === old.refreshToken)
          clearAuth();
        return null;
      }
      const session = {
        ...data.session,
        refreshToken: data.session.refreshToken || old.refreshToken,
      };
      saveAuth(session);
      return session;
    } catch {
      return null;
    }
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export async function restoreAuth(): Promise<AuthSession | null> {
  let current = storedAuth();
  if (!current) return null;
  if (current.expiresAt * 1000 < Date.now() + 30_000)
    current = await refreshAuth();
  if (!current) return null;

  try {
    const response = await fetch("/api/v1/auth/session", {
      headers: { Authorization: `Bearer ${current.accessToken}` },
      cache: "no-store",
    });
    if (response.status === 401) return refreshAuth();
    const data = await responseJSON(response);
    if (!response.ok || !isRecord(data.session)) {
      clearAuth();
      return null;
    }
    const verified = data.session;
    const session: AuthSession = {
      accessToken: current.accessToken,
      refreshToken: current.refreshToken,
      expiresAt:
        typeof verified.expiresAt === "number"
          ? verified.expiresAt
          : current.expiresAt,
      email:
        typeof verified.email === "string" ? verified.email : current.email,
      userId:
        typeof verified.userId === "string"
          ? verified.userId
          : current.userId,
      tenantId:
        typeof verified.tenantId === "string"
          ? verified.tenantId
          : current.tenantId,
      stationId:
        typeof verified.stationId === "string"
          ? verified.stationId
          : current.stationId,
      actorRole: verified.actorRole as UserRole,
    };
    if (!isAuthSession(session)) {
      clearAuth();
      return null;
    }
    saveAuth(session);
    return session;
  } catch {
    return null;
  }
}
