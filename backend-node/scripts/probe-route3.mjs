import { buildApp } from '../src/app.ts';
import { createDatabase } from '../src/config/database.ts';
import { parseEnv } from '../src/config/env.ts';
import { createNeonTokenVerifier } from '../src/modules/auth/token-verifier.ts';
import { PostgresMembershipRepository } from '../src/modules/auth/membership-repository.ts';
import { NeonAuthClient } from '../src/modules/auth/neon-auth-client.ts';
const config = parseEnv();
const database = createDatabase(config);
const client = new NeonAuthClient(config);
const app = await buildApp({
  config, database: { health: database.health, db: database.db },
  tokenVerifier: createNeonTokenVerifier(config),
  memberships: new PostgresMembershipRepository(database.executor),
  neonAuthClient: client,
  logger: true,
});
const res = await app.inject({ method:'POST', url:'/api/v1/auth/login', payload:{email:'demo.owner2@servlav.test', password:'SI_SECRET_PASSWORD_W93PHN6K'} });
const s = JSON.parse(res.body).session ?? {};
console.log('KEYS:', Object.keys(s), 'tenant', s.tenantId, 'role', s.actorRole);
await app.close(); await database.pool?.end?.(); process.exit(0);
