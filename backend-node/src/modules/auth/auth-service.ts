import type { TokenVerifier } from './token-verifier.js';
import type { MembershipResolver } from './membership-repository.js';
import { NeonAuthClient } from './neon-auth-client.js';
import type {
  AuthConfigResponse,
  AuthSessionResponse,
  LoginRequest,
  OnboardingRequest,
  RefreshRequest,
  SignupRequest,
} from './auth-types.js';
import {
  resolveBestEffortSession,
  verifyAndRequireMembership,
} from './session-resolver.js';

export type {
  AuthConfigResponse,
  AuthSessionResponse,
  LoginRequest,
  OnboardingRequest,
  RefreshRequest,
  SignupRequest,
} from './auth-types.js';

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
    const session = await verifyAndRequireMembership(
      this.tokenVerifier,
      this.memberships,
      accessToken,
      '',
      'Session token could not be verified',
    );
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

  async login(req: LoginRequest): Promise<{ session: AuthSessionResponse }> {
    const tokens = await this.neonAuth.login(req.email, req.password);
    const session = await resolveBestEffortSession(
      this.tokenVerifier,
      this.memberships,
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
      await resolveBestEffortSession(
        this.tokenVerifier,
        this.memberships,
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
    const session = await resolveBestEffortSession(
      this.tokenVerifier,
      this.memberships,
      tokens.access_token,
      tokens.refresh_token,
      tokens.expires_in,
      tokens.email,
    );
    return { session };
  }

  async onboarding(req: OnboardingRequest): Promise<{ session: AuthSessionResponse }> {
    const session = await verifyAndRequireMembership(
      this.tokenVerifier,
      this.memberships,
      req.accessToken,
      req.refreshToken,
      'Onboarding access token could not be verified',
    );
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
