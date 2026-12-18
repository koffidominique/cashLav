import assert from 'node:assert/strict';
import { once } from 'node:events';
import { spawnSync } from 'node:child_process';
import { after, before, test } from 'node:test';
import express from 'express';
import { createErpRouter } from '../server/erpBackend.ts';

const app = express();
app.use(express.json());
app.use('/api/v1', createErpRouter());
const server = app.listen(0, '127.0.0.1');
let base: string;
before(async () => {
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Missing test address');
  base = `http://127.0.0.1:${address.port}/api/v1`;
});
after(() => server.close());

test('le serveur mémoire refuse le mode production', () => {
  const child = spawnSync(process.execPath, ['--import', 'tsx', 'server.ts'], {
    env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', timeout: 10000,
  });
  assert.notEqual(child.status, 0);
  assert.match(child.stderr, /réservé au développement/);
});

test('les routes métier et SSE refusent une session absente ou invalide', async () => {
  for (const path of ['/app/workspace', '/APP/workspace', '/app/super-admin/overview', '/events', '/stations/example/snapshot', '/tickets', '/auth/password']) {
    const response = await fetch(base + path, { method: path === '/auth/password' ? 'POST' : 'GET' });
    assert.equal(response.status, 401, path);
  }
  assert.equal((await fetch(base + '/app/workspace', { headers: { authorization: 'Bearer fake' } })).status, 401);
  assert.equal((await fetch(base + '/auth/onboarding', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ accessToken: 'fake' }),
  })).status, 401);
});

test('une session valide ne peut pas usurper un tenant ou accéder au superadmin', async () => {
  const login = await fetch(base + '/auth/login', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'owner@ivoirewash.ci', password: 'demo123' }),
  });
  assert.equal(login.status, 200);
  const { session } = await login.json() as { session: { accessToken: string } };
  const authorization = `Bearer ${session.accessToken}`;
  assert.equal((await fetch(base + '/app/workspace', { headers: { authorization } })).status, 200);
  assert.equal((await fetch(base + '/app/workspace', { headers: { authorization, 'x-tenant-id': 'other' } })).status, 403);
  assert.equal((await fetch(base + '/app/super-admin/overview', { headers: { authorization } })).status, 403);
  await fetch(base + '/auth/logout', { method: 'POST', headers: { authorization } });
  assert.equal((await fetch(base + '/app/workspace', { headers: { authorization } })).status, 401);
});
