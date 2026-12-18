import type { AppConfig } from '../../config/env.js';

export interface NeonAuthTokens {
  access_token: string;
  refresh_token: string;
  expires_in: number;
  email: string;
}

export interface NeonAuthUser {
  id: string;
  email: string;
  full_name?: string;
}

export interface NeonAuthConfig {
  configured: boolean;
  emailActionsReady: boolean;
  signupReady: boolean;
}

export class NeonAuthClientError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'NeonAuthClientError';
    this.status = status;
  }
}

async function parseJsonResponse(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('json')) {
    const text = await response.text().catch(() => '');
    throw new NeonAuthClientError(
      text || `Neon Auth responded with status ${response.status}`,
      response.status,
    );
  }
  return response.json().catch(() => null);
}

/**
 * Minimal REST client for the Neon Auth provider API.
 * Neon Auth is the identity provider; this client delegates user management
 * (signup, login, password recovery, password reset) to it and returns the
 * tokens it issues. The backend verifies those tokens cryptographically via
 * createNeonTokenVerifier (JWKS).
 */
export class NeonAuthClient {
  private readonly baseUrl: string;

  constructor(config: Pick<AppConfig, 'NEON_AUTH_BASE_URL'>) {
    this.baseUrl = config.NEON_AUTH_BASE_URL.replace(/\/$/, '');
  }

  private async request(
    path: string,
    options: { method?: string; body?: unknown; token?: string } = {},
  ): Promise<unknown> {
    const url = `${this.baseUrl}${path}`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (options.token) headers.Authorization = `Bearer ${options.token}`;
    const fetchInit: RequestInit = {
      method: options.method ?? 'GET',
      headers,
    };
    if (options.body !== undefined) {
      fetchInit.body = JSON.stringify(options.body);
    }
    const response = await fetch(url, fetchInit);
    const data = await parseJsonResponse(response);
    if (!response.ok) {
      const message =
        data && typeof data === 'object' && 'message' in data
          ? String((data as Record<string, unknown>).message)
          : `Neon Auth request failed (${response.status})`;
      throw new NeonAuthClientError(message, response.status);
    }
    return data;
  }
  async health(): Promise<NeonAuthConfig> {
    const data = (await this.request('/v1/config', { method: 'GET' })) as
      | Record<string, unknown>
      | null;
    return {
      configured: data?.['configured'] === true,
      emailActionsReady: data?.['email_actions_ready'] === true,
      signupReady: data?.['signup_ready'] === true,
    };
  }

  async signup(
    email: string,
    password: string,
    fullName: string,
  ): Promise<{
    pendingEmailConfirmation: boolean;
    tokens?: NeonAuthTokens;
  }> {
    const data = (await this.request('/v1/signup', {
      method: 'POST',
      body: { email, password, data: { full_name: fullName } },
    })) as Record<string, unknown> | null;

    const pending = data?.['pending_email_confirmation'] === true;
    const tokens =
      data?.['access_token'] && data?.['refresh_token']
        ? {
            access_token: String(data['access_token']),
            refresh_token: String(data['refresh_token']),
            expires_in: typeof data['expires_in'] === 'number'
              ? data['expires_in']
              : 24 * 60 * 60,
            email,
          }
        : undefined;
    return { pendingEmailConfirmation: pending, ...(tokens ? { tokens } : {}) };
  }

  async login(email: string, password: string): Promise<NeonAuthTokens> {
    const data = (await this.request('/v1/token', {
      method: 'POST',
      body: { email, password },
    })) as Record<string, unknown> | null;

    if (!data?.['access_token'] || !data?.['refresh_token']) {
      throw new NeonAuthClientError('Neon Auth did not return tokens', 502);
    }
    return {
      access_token: String(data['access_token']),
      refresh_token: String(data['refresh_token']),
      expires_in: typeof data['expires_in'] === 'number' ? data['expires_in'] : 24 * 60 * 60,
      email,
    };
  }

  async refresh(refreshToken: string): Promise<NeonAuthTokens> {
    const data = (await this.request('/v1/refresh', {
      method: 'POST',
      body: { refresh_token: refreshToken },
    })) as Record<string, unknown> | null;

    if (!data?.['access_token']) {
      throw new NeonAuthClientError('Neon Auth did not return an access token', 502);
    }
    return {
      access_token: String(data['access_token']),
      refresh_token: String(data?.['refresh_token'] ?? refreshToken),
      expires_in: typeof data['expires_in'] === 'number' ? data['expires_in'] : 24 * 60 * 60,
      email: typeof data['email'] === 'string' ? String(data['email']) : '',
    };
  }

  async recover(email: string): Promise<{ message: string }> {
    const data = (await this.request('/v1/recover', {
      method: 'POST',
      body: { email },
    })) as Record<string, unknown> | null;
    return {
      message:
        typeof data?.['message'] === 'string'
          ? String(data['message'])
          : 'Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.',
    };
  }

  async resetPassword(accessToken: string, password: string): Promise<void> {
    await this.request('/v1/password', {
      method: 'POST',
      token: accessToken,
      body: { password },
    });
  }

  async logout(accessToken?: string): Promise<void> {
    const options: { method: string; body: {}; token?: string } = {
      method: 'POST',
      body: {},
    };
    if (accessToken) options.token = accessToken;
    await this.request('/v1/logout', options).catch(() => undefined);
  }

  async getUser(accessToken: string): Promise<NeonAuthUser> {
    const data = (await this.request('/v1/user', {
      method: 'GET',
      token: accessToken,
    })) as Record<string, unknown> | null;
    const user: NeonAuthUser = {
      id: typeof data?.['id'] === 'string' ? String(data['id']) : '',
      email: typeof data?.['email'] === 'string' ? String(data['email']) : '',
    };
    if (typeof data?.['full_name'] === 'string') {
      user.full_name = String(data['full_name']);
    }
    return user;
  }
}