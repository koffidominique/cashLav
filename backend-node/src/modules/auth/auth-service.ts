import type { TokenVerifier, AuthenticatedIdentity } from './token-verifier.js';
import type { MembershipResolver, ActiveMembership } from './membership-repository.js';
import { NeonAuthClient } from './neon-auth-client.js';

export interface AuthConfigResponse { configured: boolean; emailActionsReady: boolean; signupReady: boolean; }

export interface LoginRequest { email: string; password: string; }

export interface SignupRequest { email: string; password: string; fullName: string; }

export interface RefreshRequest { refreshToken: string; }

export interface OnboardingRequest {
  companyName: string;
  stationName: string;
  commune: string;
  stationAddress: string;
  stationPhone: string;
  fullName: string;
  pinCode: string;
  accessToken: string;
  refreshToken: string;
}

export interface AuthSessionResponse { accessToken: string; refreshToken: string; expiresAt: number; email: string; tenantId: string; stationId: string; actorRole: string; }

const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000000';
const DEFAULT_STATION_ID = '00000000-0000-0000-0000-000000000000';

function nowPlusSeconds(seconds: number): number {
  return Math.floor(Date.now() / 1000) + seconds;
}

/**
 * AuthService delegates identity operations to Neon Auth and resolves ERP
 * memberships from PostgreSQL to build the session contract expected by the
 * frontend (accessToken, refreshToken, expiresAt, email, tenantId, stationId,
 * actorRole). JWTs issued by Neon Auth are verified cryptographically via the
 * injected TokenVerifier (JWKS).
 */
export class AuthService {
  constructor(
    private readonly neonAuth: NeonAuthClient,
    private readonly tokenVerifier: TokenVerifier,
    private readonly memberships: MembershipResolver,
  ) {}

  async getSession(accessToken: string): Promise<{ session: AuthSessionResponse }> {
    let identity: AuthenticatedIdentity;
    try {
      identity = await this.tokenVerifier.verify(accessToken);
    } catch {
      throw new Error('Session token could not be verified');
    }

    const active = await this.memberships.listActiveMemberships(identity.subject);
    if (active.length === 0) {
      throw new Error('No active ERP membership');
    }

    const membership = active[0]!;
    const session: AuthSessionResponse = {
      accessToken,
      refreshToken: '',
      expiresAt: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
      email: identity.email ?? '',
      tenantId: membership.tenantId,
      stationId: membership.stationIds[0] ?? '',
      actorRole: membership.role,
    };

    return { session };
  }

  async getConfig(): Promise<AuthConfigResponse> {
    const config = await this.neonAuth.health();
    return {
      configured: config.configured,
      emailActionsReady: config.emailActionsReady,
      signupReady: config.signupReady,
    };
  }

  private async resolveSession(
    accessToken: string,
    refreshToken: string,
    expiresIn: number,
    email: string,
  ): Promise<AuthSessionResponse> {
    let identity: AuthenticatedIdentity;
    try {
      identity = await this.tokenVerifier.verify(accessToken);
    } catch {
      throw new Error('Session token could not be verified');
    }

    let tenantId = DEFAULT_TENANT_ID;
    let stationId = DEFAULT_STATION_ID;
    let actorRole = 'CASHIER';

    try {
      const active = await this.memberships.listActiveMemberships(identity.subject);
      const membership = active[0];
      if (membership) {
        tenantId = membership.tenantId;
        stationId = membership.stationIds[0] ?? DEFAULT_STATION_ID;
        actorRole = membership.role;
      }
    } catch {
      // Membership lookup is best-effort for session construction; keep defaults.
    }

    return {
      accessToken,
      refreshToken,
      expiresAt: nowPlusSeconds(expiresIn),
      email: identity.email ?? email,
      tenantId,
      stationId,
      actorRole,
    };
  }

  async login(req: LoginRequest): Promise<{ session: AuthSessionResponse }> {
    const tokens = await this.neonAuth.login(req.email, req.password);
    const session = await this.resolveSession(
      tokens.access_token,
      tokens.refresh_token,
      tokens.expires_in,
      tokens.email,
    );
    return { session };
  }

  async signup(req: SignupRequest): Promise<{ message: string; pendingEmailConfirmation: boolean }> {
    if (!req.password || req.password.length < 5) {
      throw new Error('Mot de passe trop court');
    }

    const result = await this.neonAuth.signup(req.email, req.password, req.fullName);

    if (result.tokens) {
      const session = await this.resolveSession(
        result.tokens.access_token,
        result.tokens.refresh_token,
        result.tokens.expires_in,
        result.tokens.email,
      );
      return {
        message: result.pendingEmailConfirmation
          ? 'Compte créé. Vérifiez votre adresse e-mail.'
          : 'Compte créé avec succès.',
        pendingEmailConfirmation: result.pendingEmailConfirmation,
      };
    }

    return {
      message: 'Compte créé. Vérifiez votre adresse e-mail.',
      pendingEmailConfirmation: true,
    };
  }

  async refresh(req: RefreshRequest): Promise<{ session: AuthSessionResponse }> {
    const tokens = await this.neonAuth.refresh(req.refreshToken);
    const session = await this.resolveSession(
      tokens.access_token,
      tokens.refresh_token,
      tokens.expires_in,
      tokens.email,
    );
    return { session };
  }

  async onboarding(req: OnboardingRequest): Promise<{ session: AuthSessionResponse }> {
    let identity: AuthenticatedIdentity;
    try {
      identity = await this.tokenVerifier.verify(req.accessToken);
    } catch {
      throw new Error('Onboarding access token could not be verified');
    }

    const active = await this.memberships.listActiveMemberships(identity.subject);
    if (active.length === 0) {
      throw new Error('No active ERP membership');
    }

    const membership = active[0]!;
    const session: AuthSessionResponse = {
      accessToken: req.accessToken,
      refreshToken: req.refreshToken,
      expiresAt: Math.floor(Date.now() / 1000) + 24 * 60 * 60,
      email: identity.email ?? '',
      tenantId: membership.tenantId,
      stationId: membership.stationIds[0] ?? '',
      actorRole: membership.role,
    };

    return { session };
  }

  async logout(accessToken?: string): Promise<{ success: boolean }> {
    await this.neonAuth.logout(accessToken);
    return { success: true };
  }

  async recover(email: string): Promise<{ message: string }> {
    try {
      return await this.neonAuth.recover(email);
    } catch {
      return { message: 'Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.' };
    }
  }

  async password(accessToken: string, password: string): Promise<{ success: boolean }> {
    await this.neonAuth.resetPassword(accessToken, password);
    return { success: true };
  }
}
