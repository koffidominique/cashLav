const { NeonAuthClient } = await import('../src/modules/auth/neon-auth-client.ts');
const { createNeonTokenVerifier } = await import('../src/modules/auth/token-verifier.ts');
const { PostgresMembershipRepository } = await import('../src/modules/auth/membership-repository.ts');
const { createDatabase } = await import('../src/config/database.ts');
const { parseEnv } = await import('../src/config/env.ts');
const { resolveSession } = await import('../src/modules/auth/session-resolver.ts');
const config = parseEnv();
const client = new NeonAuthClient(config);
const verifier = createNeonTokenVerifier(config);
const database = createDatabase(config);
const m = new PostgresMembershipRepository(database.executor);
const tokens = await client.login('probe.test+4@example.com','SI_SECRET_PASSWORD_W93PHN6K');
console.log('email:', JSON.stringify(tokens.email));
try {
  const session = await resolveSession(verifier, m, tokens.access_token, tokens.refresh_token, tokens.expires_in, tokens.email);
  console.log('SESSION OK', JSON.stringify(session).slice(0,300));
} catch(e){ console.log('RESOLVE ERR', e.message); }
await database.pool?.end?.(); process.exit(0);
