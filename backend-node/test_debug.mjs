import { buildApp } from './dist/app.js';

const config = { NODE_ENV: "test", LOG_LEVEL: "silent", FRONTEND_URL: "http://localhost:5173" };
const tokenVerifier = { verify: async () => ({ subject: "u1", email: "e@x", expiresAt: 2_000_000_000 }) };
const memberships = { listActiveMemberships: async () => [{ tenantId: "tenant-a", stationIds: ["station-a"], role: "OWNER", permissions: ["analytics.view"] }] };
const fakeDb = { execute: async () => ({ rows: [] }) };

const app = await buildApp({ config, database: { health: { ping: async () => undefined }, db: fakeDb }, tokenVerifier, memberships, logger: false });

const response = await app.inject({
  method: 'GET',
  url: '/api/v1/app/analytics/overview?tenantId=tenant-a&stationId=station-a&period=7d',
  headers: { authorization: 'Bearer trusted-token', 'x-tenant-id': 'tenant-a', 'x-station-id': 'station-a' },
});

console.log('STATUS:', response.statusCode);
console.log('BODY:', JSON.stringify(response.json(), null, 2));
await app.close();
