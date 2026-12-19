// replicate the client exactly
const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const origin='http://localhost:3000';
const url = `${B}/sign-in/email`;
const response = await fetch(url, {method:'POST', headers:{'Content-Type':'application/json', Origin: origin}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true})});
console.log('status', response.status);
const sc = response.headers.get('set-cookie');
console.log('set-cookie header fetch:', sc?.slice(0,60));
