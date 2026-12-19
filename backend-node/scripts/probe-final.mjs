const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
const t = await client.login('probe.test+4@example.com','SI_SECRET_PASSWORD_W93PHN6K');
console.log('LOGIN OK access=', t.access_token.slice(0,25), 'refresh=', t.refresh_token.slice(0,25), 'exp_in=', t.expires_in);
// refresh flow
const t2 = await client.refresh(t.refresh_token);
console.log('REFRESH OK access=', t2.access_token.slice(0,25));
