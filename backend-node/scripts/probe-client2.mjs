const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const response = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true})});
console.log('status', response.status);
const sc = response.headers.get('set-cookie');
console.log('set-cookie:', JSON.stringify(sc)?.slice(0,120));
console.log('jwt:', response.headers.get('set-auth-jwt')?.slice(0,20));
