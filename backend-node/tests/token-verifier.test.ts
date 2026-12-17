import { describe, expect, it } from 'vitest';
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from 'jose';
import { AuthenticationError, createNeonTokenVerifier } from '../src/modules/auth/token-verifier.js';

async function setup() {
  const { privateKey, publicKey } = await generateKeyPair('RS256');
  const publicJwk = await exportJWK(publicKey);
  publicJwk.kid = 'unit-test-key';
  publicJwk.alg = 'RS256';
  publicJwk.use = 'sig';
  const keyResolver = createLocalJWKSet({ keys: [publicJwk] });
  const config = {
    NEON_AUTH_JWKS_URL: 'https://auth.example.invalid/.well-known/jwks.json',
    NEON_AUTH_ISSUER: 'https://auth.example.invalid',
    NEON_AUTH_AUDIENCE: 'servlavauto-api',
  };
  const verifier = createNeonTokenVerifier(config, keyResolver);
  const now = Math.floor(Date.now() / 1000);
  const sign = (overrides: Record<string, unknown> = {}) => new SignJWT({ email: 'person@example.invalid', ...overrides })
    .setProtectedHeader({ alg: 'RS256', kid: 'unit-test-key' })
    .setSubject('stable-neon-user-id')
    .setIssuer(config.NEON_AUTH_ISSUER)
    .setAudience(config.NEON_AUTH_AUDIENCE)
    .setIssuedAt(now)
    .setExpirationTime(now + 60)
    .sign(privateKey);
  return { verifier, sign };
}

describe('Neon JWT verification', () => {
  it('accepts correctly signed tokens and extracts stable identity', async () => {
    const { verifier, sign } = await setup();
    const identity = await verifier.verify(await sign());
    expect(identity).toMatchObject({ subject: 'stable-neon-user-id', email: 'person@example.invalid', issuer: 'https://auth.example.invalid' });
  });

  it('rejects invalid signatures', async () => {
    const { verifier, sign } = await setup();
    const other = await generateKeyPair('RS256');
    const token = await new SignJWT({ email: 'person@example.invalid' })
      .setProtectedHeader({ alg: 'RS256', kid: 'unit-test-key' })
      .setSubject('stable-neon-user-id')
      .setIssuer('https://auth.example.invalid')
      .setAudience('servlavauto-api')
      .setIssuedAt().setExpirationTime('1m').sign(other.privateKey);
    await expect(verifier.verify(token)).rejects.toBeInstanceOf(AuthenticationError);
    await expect(sign()).resolves.toBeTruthy();
  });

  it('rejects expired, wrong issuer, wrong audience, and malformed tokens', async () => {
    const { verifier } = await setup();
    const { privateKey } = await generateKeyPair('RS256');
    const make = (issuer: string, audience: string, exp: number) => new SignJWT({})
      .setProtectedHeader({ alg: 'RS256', kid: 'unit-test-key' }).setSubject('stable-neon-user-id')
      .setIssuer(issuer).setAudience(audience).setExpirationTime(exp).sign(privateKey);
    await expect(verifier.verify('not.a.jwt')).rejects.toBeInstanceOf(AuthenticationError);
    await expect(verifier.verify(await make('https://auth.example.invalid', 'servlavauto-api', 1))).rejects.toBeInstanceOf(AuthenticationError);
    await expect(verifier.verify(await make('https://wrong.example.invalid', 'servlavauto-api', Math.floor(Date.now() / 1000) + 60))).rejects.toBeInstanceOf(AuthenticationError);
    await expect(verifier.verify(await make('https://auth.example.invalid', 'other-api', Math.floor(Date.now() / 1000) + 60))).rejects.toBeInstanceOf(AuthenticationError);
  });
});
