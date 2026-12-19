// replicate request(): parseNeonJsonResponse consumes body BEFORE reading headers — that's fine.
// but maybe headers.get('set-cookie') is fine... test exact code path:
const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const fetchInit = {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true})};
const response = await fetch(`${B}/sign-in/email`, fetchInit);
const data = await response.json().catch(()=>null);
const sc = response.headers.get('set-cookie');
const m = /__Secure-neon-auth\.session_token=([^;]+)/.exec(sc ?? '');
console.log('sessionToken?', !!m?.[1], 'jwt?', !!response.headers.get('set-auth-jwt'));
console.log('sc', sc?.slice(0,80));
