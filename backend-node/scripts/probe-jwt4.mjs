const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const r1 = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K'})});
const j1 = await r1.json();
const token = j1.token;
console.log('token', token.slice(0,10));
// case 1: Cookie header manual
let r2 = await fetch(`${B}/get-session`, {headers:{Cookie:`__Secure-neon-auth.session_token=${token}`, Origin:'http://localhost:3000'}});
console.log('case1', r2.status, (await r2.text()).slice(0,80));
// case 2: sign-in with cookie jar semantics: pass token in body? try bearer
r2 = await fetch(`${B}/get-session`, {headers:{Authorization:`Bearer ${token}`, Origin:'http://localhost:3000'}});
console.log('case2', r2.status, (await r2.text()).slice(0,80));
