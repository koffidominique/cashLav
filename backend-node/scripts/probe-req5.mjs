// Maybe the failing piece is Origin header made absent when redirect... Let's directly call client.request via any cast:
const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
const res = await client.request('/sign-in/email', {method:'POST', body:{email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true}});
console.log('jwt?', !!res.jwt, 'sessionToken?', !!res.sessionToken, 'token?', res.sessionToken?.slice(0,10));
