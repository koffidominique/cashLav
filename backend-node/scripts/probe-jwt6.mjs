const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const r1 = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K'})});
const j1 = await r1.json();
const token = j1.token;
const r2 = await fetch(`${B}/get-session`, {headers:{Cookie:`__Secure-neon-auth.session_token=${token};`, Origin:'http://localhost:3000'}});
console.log('with trailing semicolon', r2.status, r2.headers.get('set-auth-jwt')?.slice(0,20));
const r3 = await fetch(`${B}/get-session`, {headers:{Cookie:`__Secure-neon-auth.session_token=${token} ;x=1`, Origin:'http://localhost:3000'}});
console.log('with junk', r3.status, r3.headers.get('set-auth-jwt')?.slice(0,20));
