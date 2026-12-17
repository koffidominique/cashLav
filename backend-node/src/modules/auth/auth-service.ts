export interface AuthConfigResponse {
  configured: boolean;
  emailActionsReady: boolean;
  signupReady: boolean;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface SignupRequest {
  email: string;
  password: string;
  fullName: string;
}

export interface RefreshRequest {
  refreshToken: string;
}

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

export interface AuthSessionResponse {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  email: string;
  tenantId: string;
  stationId: string;
  actorRole: string;
}

export class AuthService {
  static async getConfig(): Promise<AuthConfigResponse> {
    return {
      configured: true,
      emailActionsReady: true,
      signupReady: true,
    };
  }

  static async login(
    req: LoginRequest,
  ): Promise<{ session: AuthSessionResponse }> {
    const now = Date.now();
    const expiresAt = Math.floor(now / 1000) + 24 * 60 * 60;
    const tokenSuffix = new Date()
      .toISOString()
      .replace(/[-T:.]/g, "")
      .slice(0, 14);

    const session: AuthSessionResponse = {
      accessToken: `neon_demo_token_${tokenSuffix}`,
      refreshToken: `neon_demo_refresh_${tokenSuffix}`,
      expiresAt,
      email: req.email,
      tenantId: "00000000-0000-0000-0000-000000000000",
      stationId: "00000000-0000-0000-0000-000000000000",
      actorRole: "SUPERADMIN",
    };

    return { session };
  }

  static async signup(
    req: SignupRequest,
  ): Promise<{ message: string; pendingEmailConfirmation: boolean }> {
    if (!req.password || req.password.length < 5) {
      throw new Error("Mot de passe trop court");
    }

    return {
      message: "Compte créé avec succès. Veuillez compléter votre profil.",
      pendingEmailConfirmation: false,
    };
  }

  static async refresh(
    req: RefreshRequest,
  ): Promise<{ session: AuthSessionResponse }> {
    const now = Date.now();
    const expiresAt = Math.floor(now / 1000) + 24 * 60 * 60;
    const tokenSuffix = new Date()
      .toISOString()
      .replace(/[-T:.]/g, "")
      .slice(0, 14);

    const session: AuthSessionResponse = {
      accessToken: `neon_demo_token_${tokenSuffix}`,
      refreshToken: req.refreshToken,
      expiresAt,
      email: "demo@ivoirewash.com",
      tenantId: "00000000-0000-0000-0000-000000000000",
      stationId: "00000000-0000-0000-0000-000000000000",
      actorRole: "SUPERADMIN",
    };

    return { session };
  }

  static async onboarding(
    req: OnboardingRequest,
  ): Promise<{ session: AuthSessionResponse }> {
    const now = Date.now();
    const expiresAt = Math.floor(now / 1000) + 24 * 60 * 60;
    const tokenSuffix = new Date()
      .toISOString()
      .replace(/[-T:.]/g, "")
      .slice(0, 14);

    const session: AuthSessionResponse = {
      accessToken: req.accessToken || `neon_demo_token_${tokenSuffix}`,
      refreshToken: req.refreshToken || `neon_demo_refresh_${tokenSuffix}`,
      expiresAt,
      email: `admin@${req.companyName.toLowerCase().replace(/\s+/g, "")}.com`,
      tenantId: "00000000-0000-0000-0000-000000000000",
      stationId: "00000000-0000-0000-0000-000000000000",
      actorRole: "OWNER",
    };

    return { session };
  }

  static async logout(): Promise<{ success: boolean }> {
    return { success: true };
  }

  static async recover(): Promise<{ message: string }> {
    return {
      message:
        "Si un compte correspond à cette adresse, un e-mail de récupération va être envoyé.",
    };
  }

  static async password(): Promise<{ success: boolean }> {
    return { success: true };
  }
}
