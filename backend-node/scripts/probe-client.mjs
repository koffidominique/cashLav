// import the actual NeonAuthClient via tsx
const mod = await import('../src/modules/auth/neon-auth-client.ts');
const client = new mod.NeonAuthClient({NEON_AUTH_BASE_URL:'https://ep-plain-smoke-bjr1jngt.neonauth.c-3.eu-west-2.aws.neon.tech/neondb/auth', FRONTEND_URL:'http://localhost:3000'});
try {
  const t = await client.login('probe.test+4@example.com','SI_SECRET_PASSWORD_W93PHN6K');
  console.log('OK expires_in', t.expires_in, 'access', t.access_token.slice(0,20), 'refresh', t.refresh_token.slice(0,20));
} catch (e) {
  console.log('ERR', e.name, e.status, e.message);
}
