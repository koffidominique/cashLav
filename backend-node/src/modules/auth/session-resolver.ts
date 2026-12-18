import type { TokenVerifier, AuthenticatedIdentity } from './token-verifier.js';
import type { MembershipResolver } from './membership-repository.js';
import type { AuthSessionResponse } from './auth-types.js';

export const DEFAULT_TENANT_ID = '00000000-0000-0000-0000-000000000000';
export const DEFAULT_STATION_ID = '00000000-0000-0000-0000-000000000000';
const DAY_SECONDS = 24 * 60 * 60;

export function nowPlusSeconds(seconds: number): number {
  return Math.floor(Date.now() / 1000) + seconds;
}

export async function verifyAndRequireMembership(
  tokenVerifier: TokenVerifier,
  memberships: MembershipResolver,
  accessToken: string,
  refreshToken: string,
  verifyErrorMessage: string,
): Promise<AuthSessionResponse> {
  let identity: AuthenticatedIdentity;
  try {
    identity = await tokenVerifier.verify(accessToken);
  } catch {
    throw new Error(verifyErrorMessage);
  }

  const active = await memberships.listActiveMemberships(identity.subject);
  if (active.length === 0) {
    throw new Error('No active ERP membership');
  }

  const membership = active[0]!;
  return {
    accessToken,
    refreshToken,
    expiresAt: nowPlusSeconds(DAY_SECONDS),
    email: identity.email ?? '',
    tenantId: membership.tenantId,
    stationId: membership.stationIds[0] ?? '',
    actorRole: membership.role,
  };
}

export async function resolveBestEffortSession(
  tokenVerifier: TokenVerifier,
  memberships: MembershipResolver,
  accessToken: string,
  refreshToken: string,
  expiresIn: number,
  email: string,
): Promise<AuthSessionResponse> {
  let identity: AuthenticatedIdentity;
  try {
    identity = await tokenVerifier.verify(accessToken);
  } catch {
    throw new Error('Session token could not be verified');
  }

  let tenantId = DEFAULT_TENANT_ID;
  let stationId = DEFAULT_STATION_ID;
  let actorRole = 'CASHIER';

  try {
    const active = await memberships.listActiveMemberships(identity.subject);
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
