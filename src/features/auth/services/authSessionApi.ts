import type {
  AuthConfig,
  AuthSession,
  OnboardingDetails,
  PendingAuthTokens,
  SignupResult,
} from "../types.ts";
import {
  clearAuth,
  isAuthSession,
  responseError,
  responseJSON,
  saveAuth,
  storedAuth,
} from "./authStorage.ts";
import { AuthUnavailableError } from "../../../lib/authErrors.ts";

export async function authConfig(): Promise<AuthConfig> {
  const response = await fetch("/api/v1/auth/config", { cache: "no-store" });
  if (!response.ok) {
    throw new AuthUnavailableError(
      `Configuration authentification indisponible (${response.status})`,
      { status: response.status, transient: response.status >= 500 || response.status === 429 },
    );
  }
  let data: Record<string, unknown>;
  try {
    data = await responseJSON(response);
  } catch (error) {
    throw new AuthUnavailableError("Configuration authentification indisponible", { cause: error });
  }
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

export async function resetPassword(token: string, password: string): Promise<void> {
  if (password.length < 5)
    throw new Error("Le mot de passe doit contenir au moins 5 caractères.");
  const response = await fetch("/api/v1/auth/reset-password", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ token, password }),
  });
  const data = await responseJSON(response);
  if (!response.ok)
    throw responseError(data, "La réinitialisation du mot de passe a échoué");
}

export async function updatePassword(
  accessToken: string,
  password: string,
): Promise<void> {
  if (password.length < 5)
    throw new Error("Le mot de passe doit contenir au moins 5 caractères.");
  const sessionToken = storedAuth()?.refreshToken;
  const response = await fetch("/api/v1/auth/password", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({
      password,
      ...(sessionToken ? { refreshToken: sessionToken } : {}),
    }),
  });
  const data = await responseJSON(response);
  if (!response.ok)
    throw responseError(data, "Le mot de passe n’a pas pu être modifié");
}

export async function completeOnboarding(
  tokens: PendingAuthTokens,
  details: OnboardingDetails,
): Promise<AuthSession> {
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
