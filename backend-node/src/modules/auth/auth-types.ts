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
