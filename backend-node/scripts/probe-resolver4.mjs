const { PostgresMembershipRepository } = await import('../src/modules/auth/membership-repository.ts');
const { createDatabase } = await import('../src/config/database.ts');
const { parseEnv } = await import('../src/config/env.ts');
const config = parseEnv();
const database = createDatabase(config);
const m = new PostgresMembershipRepository(database.executor);
// different subject: the demo.owner2 one (which we provisioned) vs probe.test+4 (no membership)
const list = await m.listActiveMemberships('923d975f-b64e-49c5-8e44-a3bf6a09c683').catch(e=>console.log('ERR', e.message));
console.log('demo.owner2:', JSON.stringify(list)?.slice(0,150));
const list2 = await m.listActiveMemberships('1a03e8f2-70ce-4ed2-9594-9e167f0cb8c6').catch(e=>console.log('ERR2', e.message));
console.log('probe4:', JSON.stringify(list2)?.slice(0,100));
await database.pool?.end?.(); process.exit(0);
