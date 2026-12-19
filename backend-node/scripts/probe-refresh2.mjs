// login-> sessionToken -> get-session to get JWT. Two-step approach for tokensFrom
const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
const res = await client.request('/sign-in/email', {method:'POST', body:{email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true}});
const r2 = await client.request('/get-session', {token: res.sessionToken});
console.log('step2 jwt?', !!r2.jwt, 'user?', JSON.stringify(r2.data)?.slice(0,80));
