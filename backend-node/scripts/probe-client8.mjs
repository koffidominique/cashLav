const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
console.log('request src:', mod.NeonAuthClient.prototype.request.toString().slice(0, 700));
