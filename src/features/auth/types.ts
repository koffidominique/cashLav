import type { UserRole } from "../../types/erp.ts";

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
