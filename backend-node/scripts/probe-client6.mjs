const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
// direct fetch of the exact URL the client builds
const url = 'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth/sign-in/email';
const response = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true})});
console.log('status', response.status);
console.log('set-cookie', response.headers.get('set-cookie')?.slice(0,50));
console.log('jwt', response.headers.get('set-auth-jwt')?.slice(0,20));
