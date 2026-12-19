import { createRemoteJWKSet, jwtVerify, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import type { AppConfig } from '../../config/env.js';

export interface AuthenticatedIdentity {
  subject: string;
  email?: string;
  expiresAt: number;
  issuer?: string;
}

export class AuthenticationError extends Error {
  readonly statusCode = 401;

  constructor(message = 'Invalid bearer token') {
    super(message);
    this.name = 'AuthenticationError';
  }
}

export interface TokenVerifier {
  verify(token: string): Promise<AuthenticatedIdentity>;
}

function toIdentity(payload: JWTPayload): AuthenticatedIdentity {
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || typeof payload.exp !== 'number') {
    throw new AuthenticationError('Token is missing required subject or expiry claims');
  }
  const identity: AuthenticatedIdentity = {
    subject: payload.sub,
    expiresAt: payload.exp,
  };
  if (typeof payload.email === 'string') identity.email = payload.email;
  if (typeof payload.iss === 'string') identity.issuer = payload.iss;
  return identity;
}

export function createNeonTokenVerifier(
  config: Pick<AppConfig, 'NEON_AUTH_JWKS_URL' | 'NEON_AUTH_ISSUER' | 'NEON_AUTH_AUDIENCE'>,
  keyResolver?: JWTVerifyGetKey,
): TokenVerifier {
  const jwksUrl = new URL(config.NEON_AUTH_JWKS_URL);
  if (jwksUrl.protocol !== 'https:') throw new Error('NEON_AUTH_JWKS_URL must use HTTPS');
  const jwks = keyResolver ?? createRemoteJWKSet(jwksUrl);
  return {
    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, jwks, {
          // Neon Auth (Better Auth) signs JWTs with iss/aud equal to the
          // Neon Auth host itself; only enforce them when explicitly set.
          ...(config.NEON_AUTH_ISSUER ? { issuer: config.NEON_AUTH_ISSUER } : {}),
          ...(config.NEON_AUTH_AUDIENCE ? { audience: config.NEON_AUTH_AUDIENCE } : {}),
          algorithms: ['RS256', 'ES256', 'EdDSA'],
        });
        return toIdentity(payload);
      } catch (error) {
        if (error instanceof AuthenticationError) throw error;
        throw new AuthenticationError();
      }
    },
  };
}

export function readBearerToken(header: string | undefined): string | null {
  if (!header) return null;
  const match = /^Bearer ([^\s]+)$/i.exec(header.trim());
  return match?.[1] ?? null;
}
