const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const token='de3B84FqcUS4T4GpLmDMf3bMujji7ZpV';
// sign-in then reuse the set-cookie returned
const r1 = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K'})});
const cookie = r1.headers.get('set-cookie')?.split(';')[0];
console.log('cookie', cookie?.slice(0,60));
const r2 = await fetch(`${B}/get-session`, {headers:{Cookie: cookie ?? '', Origin:'http://localhost:3000'}});
console.log('status', r2.status, 'jwt', r2.headers.get('set-auth-jwt')?.slice(0,25));
const s = await r2.json();
console.log('session', JSON.stringify(s?.user?.email));
