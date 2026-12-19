const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
// call request with token and see error message from failing login
try { await client.login('probe.test+4@example.com','wrong'); } catch(e) { console.log('expected err:', e.status, e.message); }
try { await client.login('probe.test+4@example.com','SI_SECRET_PASSWORD_W93PHN6K'); } catch(e) { console.log('real err:', e.status, e.message); }
