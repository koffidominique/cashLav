const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const r = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K'})});
console.log('status', r.status);
console.log('set-auth-jwt', r.headers.get('set-auth-jwt')?.slice(0,20));
console.log('body', JSON.stringify(await r.json()).slice(0,200));
