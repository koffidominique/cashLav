const { createNeonTokenVerifier } = await import('../src/modules/auth/token-verifier.ts');
const { NeonAuthClient } = await import('../src/modules/auth/neon-auth-client.ts');
const { PostgresMembershipRepository } = await import('../src/modules/auth/membership-repository.ts');
const { createDatabase } = await import('../src/config/database.ts');
const { parseEnv } = await import('../src/config/env.ts');
const config = parseEnv();
const verifier = createNeonTokenVerifier(config);
const client = new NeonAuthClient(config);
const database = createDatabase(config);
const m = new PostgresMembershipRepository(database.executor);
const tokens = await client.login('probe.test+4@example.com','SI_SECRET_PASSWORD_W93PHN6K');
console.log('access token len', tokens.access_token.length);
try {
  const identity = await verifier.verify(tokens.access_token);
  console.log('VERIFIED', JSON.stringify(identity));
} catch(e) { console.log('VERIFY ERR', e.name, e.message); }
await database.pool?.end?.(); process.exit(0);
