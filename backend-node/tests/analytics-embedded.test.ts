import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';
import { drizzle } from 'drizzle-orm/pglite';
import { describe, expect, it } from 'vitest';
import { AnalyticsRepository } from '../src/repositories/analytics-repository.js';
import { AnalyticsService } from '../src/modules/analytics/analytics-service.js';
import type { Database } from '../src/config/database.js';

it('agrège seulement les stations autorisées sans multiplier les tickets par les baies', async () => {
  const pg = new PGlite();
  try {
    await pg.exec('CREATE SCHEMA auth; CREATE FUNCTION uuid_generate_v4() RETURNS uuid LANGUAGE sql AS $$ SELECT gen_random_uuid() $$;');
    const initial = await readFile(new URL('../../migrations/001_init_schema.sql', import.meta.url), 'utf8');
    await pg.exec(initial.replace('CREATE EXTENSION IF NOT EXISTS "uuid-ossp";', ''));
    await pg.exec(`
      INSERT INTO tenants (id, name) VALUES ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'Test');
      INSERT INTO stations (id, tenant_id, name) VALUES
        ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'A'),
        ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'B');
      INSERT INTO wash_bays (tenant_id, station_id, name) VALUES
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '1'),
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', '2');
      INSERT INTO wash_tickets (tenant_id, station_id, ticket_number, category, total_fcfa) VALUES
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'A1', 'BERLINE', 1000),
        ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'B1', 'BERLINE', 9000);
    `);
    const db = drizzle(pg) as unknown as Database;
    const service = new AnalyticsService(db, new AnalyticsRepository(db));
    const actor = { userId: 'u', tenantId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      stationIds: ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'], role: 'OWNER' as const, active: true, permissions: ['analytics.view'] };
    const result = await service.overview({ tenantId: actor.tenantId, stationParam: 'ALL' }, actor);
    expect(result.kpis.generatedRevenueFCFA).toBe(1000);
    expect(result.stationComparison).toHaveLength(1);
    expect(result.stationComparison[0]).toMatchObject({ washCount: 1, cashInFCFA: 1000, totalBays: 2 });
    const empty = await service.overview({ tenantId: actor.tenantId, stationParam: 'ALL' }, { ...actor, stationIds: [] });
    expect(empty.kpis.generatedRevenueFCFA).toBe(0);
    expect(empty.stationComparison).toEqual([]);
  } finally { await pg.close(); }
}, 30000);
