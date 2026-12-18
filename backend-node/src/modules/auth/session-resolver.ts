import type { TokenVerifier, AuthenticatedIdentity } from './token-verifier.js';
import type { MembershipResolver } from './membership-repository.js';
import type { AuthSessionResponse } from './auth-types.js';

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
  if (active.length === 0 || !active[0]?.stationIds[0]) {
    throw new Error('No active ERP membership');
  }

  const membership = active[0]!;
  return {
    accessToken,
    refreshToken,
    expiresAt: identity.expiresAt,
    email: identity.email ?? '',
    tenantId: membership.tenantId,
    stationId: membership.stationIds[0] ?? '',
    actorRole: membership.role,
  };
}

export async function resolveSession(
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

  const active = await memberships.listActiveMemberships(identity.subject);
  const membership = active[0];
  if (!membership || !membership.stationIds[0]) throw new Error('No active ERP membership');

  return {
    accessToken,
    refreshToken,
    expiresAt: Math.min(identity.expiresAt, nowPlusSeconds(expiresIn)),
    email: identity.email ?? email,
    tenantId: membership.tenantId,
    stationId: membership.stationIds[0]!,
    actorRole: membership.role,
  };
}
