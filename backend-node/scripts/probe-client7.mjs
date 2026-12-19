// Directly instantiate and check what request() returns by monkeypatching
const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
// wait: tsx may cache an older compiled version. Print the login source at runtime:
console.log('login fn src snippet:', mod.NeonAuthClient.prototype.login.toString().slice(0, 400));
