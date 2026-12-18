import type { UserRole } from "../types/erp.ts";

export interface AuthSession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email: string;
  userId: string;
  tenantId: string;
  stationId: string;
  actorRole: UserRole;
}

export interface AuthConfig {
  configured: boolean;
  emailActionsReady: boolean;
  signupReady: boolean;
}

export interface SignupResult {
  message: string;
  pendingEmailConfirmation: boolean;
  accessToken?: string;
  refreshToken?: string;
}

export interface PendingAuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface OnboardingDetails {
  companyName: string;
  stationName: string;
  commune: string;
  stationAddress?: string;
  stationPhone?: string;
  fullName?: string;
  pinCode?: string;
  pinCodeConfirm?: string;
}

const KEY = "ivoirewash_auth_session";
const APP_ROLES: readonly UserRole[] = [
  "SUPERADMIN",
  "OWNER",
  "MANAGER",
  "TENANT_ADMIN",
  "STATION_MANAGER",
  "CASHIER",
];

let refreshInFlight: Promise<AuthSession | null> | null = null;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isAuthSession(value: unknown): value is AuthSession {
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

async function responseJSON(
  response: Response,
): Promise<Record<string, unknown>> {
  const contentType = response.headers.get("content-type")?.toLowerCase() ?? "";
  if (contentType && !contentType.includes("json")) {
    throw new Error(
      "La route Auth ne renvoie pas de JSON. Vérifiez le proxy /api et le backend Go.",
    );
  }
  try {
    const value: unknown = await response.json();
    return isRecord(value) ? value : {};
  } catch {
    return {};
  }
}

function responseError(data: Record<string, unknown>, fallback: string): Error {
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
    // Purge complète du cache workspace (données clients/montants) : la clé
    // est suffixée par e-mail, mais on purge par préfixe pour couvrir aussi
    // les snapshots créés avant l'ajout du suffixe ou sur un autre compte.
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

export async function authConfig(): Promise<AuthConfig> {
  const response = await fetch("/api/v1/auth/config", { cache: "no-store" });
  const data = await responseJSON(response);
  if (!response.ok)
    throw responseError(data, "Configuration authentification indisponible");
  return {
    configured: data.configured === true,
    emailActionsReady: data.emailActionsReady === true,
    signupReady: data.signupReady === true,
  };
}

export async function login(
  email: string,
  password: string,
): Promise<AuthSession> {
  const response = await fetch("/api/v1/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const data = await responseJSON(response);
  if (!response.ok) throw responseError(data, "Connexion impossible");
  if (!isAuthSession(data.session))
    throw new Error("Réponse de session invalide");
  saveAuth(data.session);
  return data.session;
}

export async function signUp(
  email: string,
  password: string,
  fullName: string,
): Promise<SignupResult> {
  if (password.length < 5)
    throw new Error("Le mot de passe doit contenir au moins 5 caractères.");
  const response = await fetch("/api/v1/auth/signup", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password, fullName }),
  });
  const data = await responseJSON(response);
  if (!response.ok) throw responseError(data, "Inscription impossible");
  const result: SignupResult = {
    message:
      typeof data.message === "string"
        ? data.message
        : "Vérifiez votre boîte e-mail pour continuer.",
    pendingEmailConfirmation: data.pendingEmailConfirmation === true,
  };
  if (typeof data.accessToken === "string")
    result.accessToken = data.accessToken;
  if (typeof data.refreshToken === "string")
    result.refreshToken = data.refreshToken;
  return result;
}

export async function requestPasswordReset(email: string): Promise<string> {
  const response = await fetch("/api/v1/auth/recover", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const data = await responseJSON(response);
  if (!response.ok)
    throw responseError(data, "Demande de récupération impossible");
  return typeof data.message === "string"
    ? data.message
    : "Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.";
}

export async function updatePassword(
  accessToken: string,
  password: string,
): Promise<void> {
  if (password.length < 5)
    throw new Error("Le mot de passe doit contenir au moins 5 caractères.");
  const response = await fetch("/api/v1/auth/password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ password }),
  });
  const data = await responseJSON(response);
  if (!response.ok)
    throw responseError(data, "Le mot de passe n’a pas pu être modifié");
}

export async function completeOnboarding(
  tokens: PendingAuthTokens,
  details: OnboardingDetails,
): Promise<AuthSession> {
  // Validate PIN code if provided
  if (
    details.pinCode &&
    (!details.pinCodeConfirm || details.pinCode !== details.pinCodeConfirm)
  ) {
    throw new Error("Les codes PIN ne correspondent pas.");
  }

  const response = await fetch("/api/v1/auth/onboarding", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ...details,
      accessToken: tokens.accessToken,
      refreshToken: tokens.refreshToken,
    }),
  });
  const data = await responseJSON(response);
  if (!response.ok)
    throw responseError(data, "Création de l’entreprise impossible");
  if (!isAuthSession(data.session))
    throw new Error("Réponse de session invalide après inscription");
  saveAuth(data.session);
  return data.session;
}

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
    // A transient outage should not destroy the stored refresh token.
    return null;
  }
}

export async function logout(): Promise<void> {
  const current = storedAuth();
  clearAuth();
  await fetch("/api/v1/auth/logout", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(current ? { Authorization: `Bearer ${current.accessToken}` } : {}),
    },
    body: JSON.stringify({}),
  }).catch(() => {});
}
