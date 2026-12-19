import { buildApp } from '../src/app.ts';
import { createDatabase } from '../src/config/database.ts';
import { parseEnv } from '../src/config/env.ts';
import { createNeonTokenVerifier } from '../src/modules/auth/token-verifier.ts';
import { PostgresMembershipRepository } from '../src/modules/auth/membership-repository.ts';
import { NeonAuthClient } from '../src/modules/auth/neon-auth-client.ts';
const config = parseEnv();
const database = createDatabase(config);
const client = new NeonAuthClient(config);
const tokens = await client.login('demo.owner2@servlav.test','SI_SECRET_PASSWORD_W93PHN6K');
const app = await buildApp({
  config, database: { health: database.health, db: database.db },
  tokenVerifier: createNeonTokenVerifier(config),
  memberships: new PostgresMembershipRepository(database.executor),
  neonAuthClient: client,
  logger: false,
});
const res = await app.inject({ method:'GET', url:'/api/v1/auth/session', headers:{authorization:`Bearer ${tokens.access_token}`} });
console.log('SESSION STATUS', res.statusCode, res.body.slice(0,400));
await app.close(); await database.pool?.end?.(); process.exit(0);
