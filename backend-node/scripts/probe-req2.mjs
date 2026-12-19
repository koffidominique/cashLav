const mod = await import('../src/modules/auth/neon-auth-types.ts');
const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const response = await fetch(`${B}/sign-in/email`, {method:'POST', headers:{'Content-Type':'application/json', Origin:'http://localhost:3000'}, body: JSON.stringify({email:'probe.test+4@example.com', password:'SI_SECRET_PASSWORD_W93PHN6K', rememberMe:true})});
const data = await mod.parseNeonJsonResponse(response);
console.log('after parse, set-cookie:', response.headers.get('set-cookie')?.slice(0,50));
console.log('after parse, jwt:', response.headers.get('set-auth-jwt')?.slice(0,20));
