import type { AppConfig } from '../../config/env.js';
import {
  NeonAuthClientError,
  parseNeonJsonResponse,
  type NeonAuthConfig,
  type NeonAuthTokens,
  type NeonAuthUser,
} from './neon-auth-types.js';

export {
  NeonAuthClientError,
  type NeonAuthConfig,
  type NeonAuthTokens,
  type NeonAuthUser,
} from './neon-auth-types.js';

interface NeonAuthSessionUser {
  id?: string;
  email?: string;
  name?: string;
}

interface NeonAuthSessionPayload {
  session?: {
    expiresAt?: string;
  } | null;
  user?: NeonAuthSessionUser | null;
}

interface RequestResult {
  data: unknown;
  jwt: string | null;
  sessionToken: string | null;
}

/**
 * REST client for the Neon Auth managed service (Better Auth).
 * Uses the provider's JSON endpoints: `/ok`, `/sign-up/email`,
 * `/sign-in/email`, `/get-session`, `/forget-password`, `/reset-password`,
 * `/change-password` and `/sign-out`. The opaque session token travels in
 * `__Secure-neon-auth.session_token`; the short-lived JWT is returned by
 * `/get-session` in the `set-auth-jwt` header and is what the backend verifies.
 */
export class NeonAuthClient {
  private readonly baseUrl: string;
  private readonly origin: string;
  private readonly jwksUrl: string | null;

  constructor(config: Pick<AppConfig, 'NEON_AUTH_BASE_URL' | 'FRONTEND_URL'> & Partial<Pick<AppConfig, 'NEON_AUTH_JWKS_URL'>>) {
    this.baseUrl = config.NEON_AUTH_BASE_URL.replace(/\/+$/, '');
    this.origin = config.FRONTEND_URL;
    this.jwksUrl = config.NEON_AUTH_JWKS_URL ? config.NEON_AUTH_JWKS_URL.replace(/\/+$/, '') : null;
  }

  private async request(
    path: string,
    options: { method?: string; body?: unknown; token?: string } = {},
  ): Promise<RequestResult> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      Origin: this.origin,
    };
    if (options.token) headers.Cookie = sessionCookie(options.token);
    const fetchInit: RequestInit = {
      method: options.method ?? 'GET',
      headers,
    };
    if (options.body !== undefined) fetchInit.body = JSON.stringify(options.body);
    const response = await fetch(`${this.baseUrl}${path}`, fetchInit);
    const data = await parseNeonJsonResponse(response);
    if (!response.ok) {
      throw new NeonAuthClientError(errorMessage(data, response.status), response.status);
    }
    return {
      data,
      jwt: response.headers.get('set-auth-jwt'),
      sessionToken: readSessionCookie(response.headers.get('set-cookie')),
    };
  }

  /** Provider health/config probe. Falls back to the JWKS endpoint on older builds. */
  async health(): Promise<NeonAuthConfig> {
    const unavailable = { configured: false, emailActionsReady: false, signupReady: false };
    try {
      const response = await fetch(`${this.baseUrl}/ok`, {
        headers: { Accept: 'application/json', Origin: this.origin },
      });
      if (response.ok) return { configured: true, emailActionsReady: true, signupReady: true };
      if (response.status !== 404) return unavailable;
    } catch {
      return unavailable;
    }
    return this.healthFromJwks();
  }

  async getConfig(): Promise<NeonAuthConfig> {
    return this.health();
  }

  private async healthFromJwks(): Promise<NeonAuthConfig> {
    const url = this.jwksUrl ?? `${this.baseUrl}/.well-known/jwks.json`;
    try {
      const response = await fetch(url);
      const ready = response.ok;
      return { configured: ready, emailActionsReady: ready, signupReady: ready };
    } catch {
      return { configured: false, emailActionsReady: false, signupReady: false };
    }
  }

  async signup(
    email: string,
    password: string,
    fullName: string,
  ): Promise<{
    pendingEmailConfirmation: boolean;
    tokens?: NeonAuthTokens;
  }> {
    const response = await this.request('/sign-up/email', {
      method: 'POST',
      body: { email, password, name: fullName, rememberMe: true },
    });
    if (!response.sessionToken) return { pendingEmailConfirmation: true };
    const session = await this.getSession(response.sessionToken);
    const accessToken = response.jwt ?? session.jwt;
    if (!accessToken) return { pendingEmailConfirmation: true };
    return {
      pendingEmailConfirmation: false,
      tokens: this.tokensFrom(accessToken, response.sessionToken, email),
    };
  }

  async login(email: string, password: string): Promise<NeonAuthTokens> {
    const response = await this.request('/sign-in/email', {
      method: 'POST',
      body: { email, password, rememberMe: true },
    });
    if (!response.sessionToken) {
      throw new NeonAuthClientError('Neon Auth did not return a session token', 502);
    }
    const session = await this.getSession(response.sessionToken);
    const accessToken = response.jwt ?? session.jwt;
    if (!accessToken) {
      throw new NeonAuthClientError('Neon Auth did not return an access token', 502);
    }
    return this.tokensFrom(accessToken, response.sessionToken, email);
  }

  /** Exchange the opaque session token for a fresh short-lived JWT. */
  async refresh(refreshToken: string): Promise<NeonAuthTokens> {
    const session = await this.getSession(refreshToken);
    if (!session.jwt) {
      throw new NeonAuthClientError('Neon Auth did not return an access token', 401);
    }
    return this.tokensFrom(session.jwt, refreshToken, session.user.email || undefined);
  }

  async getSession(sessionToken: string): Promise<{
    user: NeonAuthUser;
    jwt: string | null;
    expiresAt: number | null;
  }> {
    const { data, jwt } = await this.request('/get-session', { token: sessionToken });
    const payload = (data ?? {}) as NeonAuthSessionPayload;
    const user = payload.user ?? {};
    return {
      user: {
        id: typeof user.id === 'string' ? user.id : '',
        email: typeof user.email === 'string' ? user.email : '',
        ...(typeof user.name === 'string' ? { full_name: user.name } : {}),
      },
      jwt,
      expiresAt: payload.session?.expiresAt ? Date.parse(payload.session.expiresAt) : decodeJwtExpires(jwt),
    };
  }

  async recover(email: string): Promise<{ message: string }> {
    const { data } = await this.request('/forget-password', {
      method: 'POST',
      body: { email, redirectTo: `${this.origin}/auth/reset` },
    });
    return {
      message: errorMessage(data, 200, 'Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.'),
    };
  }

  async resetPassword(token: string, password: string): Promise<void> {
    await this.request('/reset-password', {
      method: 'POST',
      body: { newPassword: password, token },
    });
  }

  async changePassword(sessionToken: string, password: string): Promise<void> {
    await this.request('/change-password', {
      method: 'POST',
      token: sessionToken,
      body: { newPassword: password },
    });
  }

  async logout(sessionToken?: string): Promise<void> {
    if (!sessionToken) return;
    await this.request('/sign-out', {
      method: 'POST',
      token: sessionToken,
      body: {},
    }).catch(() => undefined);
  }

  async getUser(sessionToken: string): Promise<NeonAuthUser> {
    return (await this.getSession(sessionToken)).user;
  }

  private tokensFrom(jwt: string, sessionToken: string, email?: string): NeonAuthTokens {
    const payload = decodeJwtPayload(jwt);
    const expires = typeof payload.exp === 'number' ? payload.exp * 1000 : null;
    const expiresIn = expires ? Math.max(60, Math.floor((expires - Date.now()) / 1000)) : 900;
    return {
      access_token: jwt,
      refresh_token: sessionToken,
      expires_in: expiresIn,
      email: email ?? (typeof payload.email === 'string' ? payload.email : ''),
    };
  }
}

function sessionCookie(value: string): string {
  return `__Secure-neon-auth.session_token=${value}`;
}

function readSessionCookie(setCookie: string | null): string | null {
  if (!setCookie) return null;
  const match = /__(?:Secure-)?neon-auth\.session_token=([^;]+)/.exec(setCookie);
  return match?.[1] ?? null;
}

function errorMessage(data: unknown, status: number, fallback?: string): string {
  if (data && typeof data === 'object' && 'message' in data) {
    const message = (data as Record<string, unknown>).message;
    if (typeof message === 'string' && message.trim()) return message;
  }
  return fallback ?? `Neon Auth request failed (${status})`;
}

function decodeJwtPayload(jwt: string): Record<string, unknown> {
  try {
    const parts = jwt.split('.');
    if (parts.length < 2) return {};
    return JSON.parse(Buffer.from(parts[1]!, 'base64url').toString('utf8')) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function decodeJwtExpires(jwt: string | null): number | null {
  if (!jwt) return null;
  const exp = decodeJwtPayload(jwt).exp;
  return typeof exp === 'number' ? exp * 1000 : null;
}