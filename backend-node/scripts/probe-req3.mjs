// Simulate request exactly but log set-cookie length
const B='https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth';
const headers={"Content-Type":"application/json",Origin:'http://localhost:3000'};
const fetchInit={method:'POST',headers};
fetchInit.body=JSON.stringify({email:'probe.test+4@example.com',password:'SI_SECRET_PASSWORD_W93PHN6K',rememberMe:true});
const response=await fetch(`${B}/sign-in/email`,fetchInit);
console.log('getCookie:', JSON.stringify(response.headers.get('set-cookie'))?.slice(0,100));
console.log('getSetCookie (undici):', JSON.stringify(response.headers.getSetCookie?.())?.slice(0,200));
