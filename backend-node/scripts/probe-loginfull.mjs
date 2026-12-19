const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
const { createNeonTokenVerifier } = await import('../src/modules/auth/token-verifier.ts');
const { PostgresMembershipRepository } = await import('../src/modules/auth/membership-repository.ts');
const { createDatabase } = await import('../src/config/database.ts');
const { parseEnv } = await import('../src/config/env.ts');
const config = parseEnv();
const verifier = createNeonTokenVerifier(config);
const database = createDatabase(config);
const memberships = new PostgresMembershipRepository(database.executor);
const { resolveSession } = await import('../src/modules/auth/session-resolver.ts');
try {
  const tokens = await client.login('probe.test+4@example.com','SI_SECRET_PASSWORD_W93PHN6K');
  console.log('tokens ok, expires_in', tokens.expires_in);
  const session = await resolveSession(verifier, memberships, tokens.access_token, tokens.refresh_token, tokens.expires_in, tokens.email);
  console.log('SESSION', JSON.stringify(session).slice(0,300));
} catch (e) {
  console.log('ERR', e.name, e.message);
}
await database.pool?.end?.();
process.exit(0);
