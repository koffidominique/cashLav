const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const r = await fetch(`${B}/sign-up/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+9@example.com', password:'SI_SECRET_PASSWORD_Z9R6XM9W', name:'P9'})});
console.log('status', r.status, 'jwt', r.headers.get('set-auth-jwt')?.slice(0,20));
