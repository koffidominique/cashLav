import type { UserRole } from "../../../types/erp.ts";
import type { AuthSession } from "../types.ts";
import { AuthUnavailableError } from '../../../lib/authErrors.ts';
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
    let response: Response;
    try {
      response = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ refreshToken: old.refreshToken }),
      });
    } catch (error) {
      throw new AuthUnavailableError("Connexion au service d’authentification impossible", { cause: error });
    }

    let data: Record<string, unknown>;
    try {
      data = await responseJSON(response);
    } catch (error) {
      throw new AuthUnavailableError("Réponse de rafraîchissement invalide", { cause: error });
    }

    if (!response.ok) {
      if (response.status >= 500 || response.status === 429) {
        throw new AuthUnavailableError(`Session indisponible (${response.status})`, { status: response.status });
      }
      if (storedAuth()?.refreshToken === old.refreshToken) clearAuth();
      return null;
    }
    if (!isAuthSession(data.session)) {
      if (storedAuth()?.refreshToken === old.refreshToken) clearAuth();
      return null;
    }
    const session: AuthSession = {
      ...data.session,
      refreshToken: data.session.refreshToken || old.refreshToken,
    };
    saveAuth(session);
    return session;
  })().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

export async function restoreAuth(): Promise<AuthSession | null> {
  let current = storedAuth();
  if (!current) return null;

  if (current.expiresAt * 1000 < Date.now() + 30_000) {
    current = await refreshAuth();
    if (!current) return null;
  }

  let response: Response;
  try {
    response = await fetch("/api/v1/auth/session", {
      headers: { Authorization: `Bearer ${current.accessToken}` },
      cache: "no-store",
    });
  } catch (error) {
    throw new AuthUnavailableError("Connexion au service d’authentification impossible", { cause: error });
  }

  if (response.status === 401) {
    const refreshed = await refreshAuth();
    if (!refreshed) {
      clearAuth();
      return null;
    }
    return refreshed;
  }

  if (!response.ok) {
    if (response.status >= 500 || response.status === 429) {
      throw new AuthUnavailableError(`Session indisponible (${response.status})`, { status: response.status });
    }
    clearAuth();
    return null;
  }

  let data: Record<string, unknown>;
  try {
    data = await responseJSON(response);
  } catch (error) {
    throw new AuthUnavailableError("Réponse de session invalide", { cause: error });
  }
  if (!isRecord(data.session)) {
    clearAuth();
    return null;
  }
  const verified = data.session;
  const session: AuthSession = {
    accessToken: current.accessToken,
    refreshToken: current.refreshToken,
    expiresAt: typeof verified.expiresAt === "number" ? verified.expiresAt : current.expiresAt,
    email: typeof verified.email === "string" ? verified.email : current.email,
    userId: typeof verified.userId === "string" ? verified.userId : current.userId,
    tenantId: typeof verified.tenantId === "string" ? verified.tenantId : current.tenantId,
    stationId: typeof verified.stationId === "string" ? verified.stationId : current.stationId,
    actorRole: verified.actorRole as UserRole,
  };
  if (!isAuthSession(session)) {
    clearAuth();
    return null;
  }
  saveAuth(session);
  return session;
}