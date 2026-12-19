import { describe, expect, it } from 'vitest';
import { parseEnv } from '../src/config/env.js';

const valid = {
  NODE_ENV: 'test', PORT: '8080', HOST: '0.0.0.0', DATABASE_URL: 'postgres://example.invalid/test',
  NEON_AUTH_BASE_URL: 'https://auth.example.invalid', NEON_AUTH_JWKS_URL: 'https://auth.example.invalid/jwks',
  FRONTEND_URL: 'https://app.example.invalid', LOG_LEVEL: 'silent',
};

describe('environment configuration', () => {
  it('accepts explicitly supplied non-production configuration', () => {
    expect(parseEnv(valid).PORT).toBe(8080);
  });

  it('rejects missing database, frontend, and Neon Auth configuration', () => {
    expect(() => parseEnv({ NODE_ENV: 'test' })).toThrow();
  });

  it('rejects non-PostgreSQL database URLs without echoing configuration values', () => {
    const secret = 'postgres://private-password@example.invalid/private-db';
    let thrown: unknown;
    try { parseEnv({ ...valid, DATABASE_URL: 'https://example.invalid', NEON_AUTH_JWKS_URL: secret }); } catch (error) { thrown = error; }
    expect(String(thrown)).toMatch(/DATABASE_URL|NEON_AUTH_JWKS_URL/);
    expect(String(thrown)).not.toContain(secret);
  });

  it('requires issuer and audience in production', () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: 'production' })).toThrow(/NEON_AUTH_ISSUER/);
  });

  it('requires HTTPS for production auth and frontend origins', () => {
    expect(() => parseEnv({ ...valid, NODE_ENV: 'production', NEON_AUTH_ISSUER: 'https://auth.example.invalid', NEON_AUTH_AUDIENCE: 'api', FRONTEND_URL: 'http://app.example.invalid' })).toThrow(/HTTPS/);
  });

  it('accepts the deployed Neon Auth base URL, issuer, audience and JWKS', () => {
    const config = parseEnv({
      ...valid,
      NEON_AUTH_ISSUER: 'https://auth.example.invalid',
      NEON_AUTH_AUDIENCE: 'https://auth.example.invalid',
      NEON_AUTH_BASE_URL: 'https://auth.example.invalid/neondb/auth',
      NEON_AUTH_JWKS_URL: 'https://auth.example.invalid/neondb/auth/.well-known/jwks.json',
    });
    expect(config.NEON_AUTH_BASE_URL.endsWith('/neondb/auth')).toBe(true);
    expect(config.NEON_AUTH_JWKS_URL).toContain('/.well-known/jwks.json');
  });
});
