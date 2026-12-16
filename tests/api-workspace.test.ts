import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { ApiError, fetchWorkspace, type SessionContext } from '../src/lib/api.ts';

const originalFetch = globalThis.fetch;
const sessionContext: SessionContext = {
  tenantId: 'tenant-uuid',
  stationId: 'station-uuid',
  actorRole: 'TENANT_ADMIN',
  actorEmail: 'owner@example.ci',
  authMode: 'supabase',
};

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('workspace loading explains when the SPA HTML fallback is returned instead of API JSON', async () => {
  globalThis.fetch = async () => new Response('<!doctype html><html><body>app</body></html>', {
    status: 200,
    headers: { 'Content-Type': 'text/html' },
  });

  await assert.rejects(
    fetchWorkspace(sessionContext),
    (error: unknown) => error instanceof ApiError
      && error.status === 502
      && error.message.includes('proxy /api')
      && error.message.includes('backend Go'),
  );
});
