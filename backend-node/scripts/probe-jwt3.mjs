const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const token='de3B84FqcUS4T4GpLmDMf3bMujji7ZpV';
const r = await fetch(`${B}/get-session`, {headers:{Cookie:`__Secure-neon-auth.session_token=${token}`, Origin:'http://localhost:3000'}});
for (const [k,v] of r.headers) console.log('H', k, '=', String(v).slice(0,60));
console.log('body', JSON.stringify(await r.json()).slice(0,120));
