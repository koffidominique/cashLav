const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const r1 = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K'})});
const setcookie = r1.headers.get('set-cookie');
console.log('setcookie raw:', setcookie);
const cookie = setcookie.split('path=/;')[0].split(/;(?=[^;]*$)/)[0];
// better: take value up to first ';'
const cv = setcookie.split(';')[0];
console.log('cv', cv.slice(0,60));
const r2 = await fetch(`${B}/get-session`, {headers:{Cookie: cv, Origin:'http://localhost:3000'}});
console.log('get-session', r2.status, r2.headers.get('set-auth-jwt')?.slice(0,25), (await r2.text()).slice(0,80));
