const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const r1 = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K'})});
const j1 = await r1.json();
const token = j1.token;
// maybe get-session requires the token to be the NEW one created after each sign-in — sign-in returns token in body but set-cookie has the canonical one
const sc = r1.headers.get('set-cookie') ?? '';
const cookieToken = sc.split('=')[1]?.split(';')[0];
console.log('body token == cookie token?', token === cookieToken);
const r2 = await fetch(`${B}/get-session`, {headers:{Cookie:`__Secure-neon-auth.session_token=${cookieToken}`, Origin:'http://localhost:3000'}});
console.log('cookie token session:', r2.status, r2.headers.get('set-auth-jwt')?.slice(0,20), (await r2.text()).slice(0,60));
