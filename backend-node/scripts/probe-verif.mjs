// verify the JWT with jose like token-verifier
const { createRemoteJWKSet, jwtVerify } = await import('jose');
const jwks = createRemoteJWKSet(new URL('https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth/.well-known/jwks.json'));
const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const r1 = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true})});
const sc = r1.headers.get('set-cookie');
const cookieToken = sc.split('=')[1]?.split(';')[0];
const r2 = await fetch(`${B}/get-session`, {headers:{Cookie:`__Secure-neon-auth.session_token=${cookieToken}`, Origin:'http://localhost:3000'}});
const jwt = r2.headers.get('set-auth-jwt');
const { payload } = await jwtVerify(jwt, jwks, { issuer: 'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech', audience: 'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech', algorithms: ['RS256','ES256','EdDSA'] });
console.log('VERIFIED sub=', payload.sub, 'exp=', payload.exp, 'email=', payload.email);
