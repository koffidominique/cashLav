const { OnboardingProvisioner } = await import('../src/modules/auth/onboarding-provisioner.ts');
const { createDatabase } = await import('../src/config/database.ts');
const { parseEnv } = await import('../src/config/env.ts');
const config = parseEnv();
const database = createDatabase(config);
const p = new OnboardingProvisioner(database.db);
try {
  await p.create({ subject: '923d975f-b64e-49c5-8e44-a3bf6a09c683', email: 'demo.owner2@servlav.test', expiresAt: 9999999999 }, {
    companyName:'Demo SARL', stationName:'Station Demo', commune:'Abidjan', stationAddress:'Rue 12', stationPhone:'0700000000', fullName:'Demo Owner 2', pinCode:'', accessToken:'x', refreshToken:'y'
  });
  console.log('PROVISIONED');
} catch(e) { console.log('ERR', e.message.slice(0,300)); }
await database.pool?.end?.();
process.exit(0);
