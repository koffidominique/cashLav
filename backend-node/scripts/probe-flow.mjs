const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
// sign-in with rememberMe true to get 7-day session cookie
const r1 = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true})});
const sc = r1.headers.get('set-cookie') ?? '';
const cookieToken = sc.split('=')[1]?.split(';')[0];
const r2 = await fetch(`${B}/get-session`, {headers:{Cookie:`__Secure-neon-auth.session_token=${cookieToken}`, Origin:'http://localhost:3000'}});
const jwt = r2.headers.get('set-auth-jwt');
console.log('jwt?', !!jwt, jwt?.slice(0,25));
console.log('body', (await r2.text()).slice(0,120));
