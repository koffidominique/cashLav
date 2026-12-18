import { describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { AuthenticationError } from '../src/modules/auth/token-verifier.js';
import { NeonAuthClient } from '../src/modules/auth/neon-auth-client.js';
import type { ActiveMembership } from '../src/modules/auth/membership-repository.js';

type Row = Record<string, unknown>;

const config = {
  NODE_ENV: 'test' as const,
  LOG_LEVEL: 'silent' as const,
  FRONTEND_URL: 'http://localhost:5173',
};

function sqlText(query: { queryChunks?: unknown[] }): string {
  return (query.queryChunks ?? [])
    .map((chunk) =>
      chunk === null || chunk === undefined
        ? '?'
        : typeof chunk === 'string'
          ? chunk
          : Array.isArray((chunk as { value?: string[] }).value)
            ? (chunk as { value: string[] }).value.join('')
            : '?',
    )
    .join('');
}

function fakeTransactionalDb(options: { packageRow?: Row; replayRow?: Row } = {}) {
  let counter = 0;
  let idempotencyInserts = 0;
  let idempotencyDeletes = 0;
  const execute = async (query: { queryChunks?: unknown[] }) => {
    const text = sqlText(query);
    if (text.includes('DELETE FROM idempotency_keys')) { idempotencyDeletes += 1; return { rows: [] }; }
    if (text.includes('INSERT INTO idempotency_keys')) {
      idempotencyInserts += 1;
      return { rows: idempotencyInserts === 1 ? [{ response_status: 0, response_body: null }] : [] };
    }
    if (text.includes('FROM idempotency_keys')) {
      return {
        rows: options.replayRow ?? [{ response_status: 201, response_body: { id: 'ticket-1', ticket_number: 'TK26010001' } }],
      };
    }
    if (text.includes('UPDATE idempotency_keys')) return { rows: [] };
    if (text.includes('service_packages')) return { rows: options.packageRow ? [options.packageRow] : [] };
    if (text.includes('tenant_ticket_counters')) return { rows: [{ last_number: ++counter }] };
    if (text.includes('INSERT INTO wash_tickets')) {
      return { rows: [{ id: 'ticket-1', ticket_number: `TK2601${String(counter).padStart(4, '0')}` }] };
    }
    return { rows: [] };
  };
  const tx = { execute };
  return {
    transaction: async <T>(fn: (tx: { execute: typeof execute }) => Promise<T>) => fn(tx),
    execute,
    idempotencyInserts: () => idempotencyInserts,
    idempotencyDeletes: () => idempotencyDeletes,
  };
}

const tokenVerifier = {
  verify: async (token: string) => {
    if (token !== 'valid-token') throw new AuthenticationError();
    return { subject: 'user-a', email: 'user@example.invalid', expiresAt: 2_000_000_000 };
  },
};

const memberships = (permissions: string[], stationIds = ['station-a']) => ({
  listActiveMemberships: async (): Promise<ActiveMembership[]> => [
    {
      tenantId: 'tenant-a',
      stationIds,
      role: 'CASHIER',
      permissions: permissions as ActiveMembership['permissions'],
    },
  ],
});

const neonAuthClient = {
  health: async () => ({ configured: true, emailActionsReady: true, signupReady: true }),
  login: async () => { throw new Error('not used'); },
  signup: async () => { throw new Error('not used'); },
  refresh: async () => { throw new Error('not used'); },
  recover: async () => ({ message: '' }),
  resetPassword: async () => undefined,
  logout: async () => undefined,
} as unknown as NeonAuthClient;

const headers = {
  authorization: 'Bearer valid-token',
  'x-tenant-id': 'tenant-a',
  'x-station-id': 'station-a',
};

describe('ticket writes behind the explicit flag', () => {
  it('creates a ticket and replays the same idempotency key', async () => {
    const db = fakeTransactionalDb({ packageRow: { name: 'Standard', prices_fcfa: { VOITURE: 2000 } } });
    const app = await buildApp({
      config,
      database: { health: { ping: async () => undefined }, db: db as never },
      tokenVerifier,
      memberships: memberships(['tickets.create']),
      neonAuthClient,
      ticketsWritesEnabled: true,
      logger: false,
    });
    try {
      const payload = {
        stationId: 'station-a',
        vehicleCategory: 'VOITURE',
        servicePackageId: 'pkg-1',
        vehiclePlate: 'AB-123-CD',
      };
      const first = await app.inject({
        method: 'POST',
        url: '/api/v1/tickets',
        headers: { ...headers, 'idempotency-key': 'key-1' },
        payload,
      });
      expect(first.statusCode).toBe(201);
      expect(first.json()).toMatchObject({ id: 'ticket-1', ticket_number: 'TK26010001' });

      const replay = await app.inject({
        method: 'POST',
        url: '/api/v1/tickets',
        headers: { ...headers, 'idempotency-key': 'key-1' },
        payload,
      });
      expect(replay.statusCode).toBe(201);
      expect(replay.json()).toMatchObject({ id: 'ticket-1', ticket_number: 'TK26010001' });
      expect(db.idempotencyInserts()).toBe(2);
    } finally {
      await app.close();
    }
  });

  it('returns 404 when the package does not exist', async () => {
    const db = fakeTransactionalDb();
    const app = await buildApp({
      config,
      database: { health: { ping: async () => undefined }, db: db as never },
      tokenVerifier,
      memberships: memberships(['tickets.create']),
      neonAuthClient,
      ticketsWritesEnabled: true,
      logger: false,
    });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/tickets',
        headers: { ...headers, 'idempotency-key': 'missing-key' },
        payload: { stationId: 'station-a', vehicleCategory: 'VOITURE', servicePackageId: 'missing' },
      });
      expect(response.statusCode).toBe(404);
      expect(response.json().code).toBe('TICKET_NOT_FOUND');
      expect(db.idempotencyDeletes()).toBe(1);
    } finally {
      await app.close();
    }
  });

  it('returns 503 DATABASE_UNAVAILABLE when writes are enabled without a database', async () => {
    const app = await buildApp({
      config,
      database: { health: { ping: async () => undefined } },
      tokenVerifier,
      memberships: memberships(['tickets.create']),
      neonAuthClient,
      ticketsWritesEnabled: true,
      logger: false,
    });
    try {
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/tickets',
        headers,
        payload: { stationId: 'station-a', vehicleCategory: 'VOITURE', servicePackageId: 'pkg-1' },
      });
      expect(response.statusCode).toBe(503);
      expect(response.json().code).toBe('DATABASE_UNAVAILABLE');
    } finally {
      await app.close();
    }
  });
});