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

export interface NeonAuthSession {
  id: string;
  token: string;
  expiresAt: string;
  userId: string;
}

export interface NeonAuthSessionResponse {
  session?: NeonAuthSession | null;
  user?: NeonAuthUser | null;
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

export async function parseNeonJsonResponse(response: Response): Promise<unknown> {
  if (response.status === 204 || response.status === 205) return null;
  const contentType = response.headers.get('content-type') ?? '';
  if (!contentType.includes('json')) {
    const text = await response.text().catch(() => '');
    if (response.ok) return null;
    throw new NeonAuthClientError(
      text || `Neon Auth responded with status ${response.status}`,
      response.status,
    );
  }
  return response.json().catch(() => null);
}