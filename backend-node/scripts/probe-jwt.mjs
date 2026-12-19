const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const token='de3B84FqcUS4T4GpLmDMf3bMujji7ZpV';
const r = await fetch(`${B}/get-session`, {headers:{Cookie:`__Secure-neon-auth.session_token=${token}`, Origin:'http://localhost:3000'}});
console.log('status', r.status);
console.log('jwt', r.headers.get('set-auth-jwt')?.slice(0,25));
const s = await r.json();
console.log('session', JSON.stringify(s?.session?.token ?? s));
