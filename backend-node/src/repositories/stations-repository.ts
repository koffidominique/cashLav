import { sql } from 'drizzle-orm';
import type { Database } from '../config/database.js';

export interface StationRecord {
  id: string;
  tenantId: string;
  name: string;
  address: string | null;
  phone: string | null;
  isActive: boolean;
}

/**
 * PostgreSQL access for the stations/bays domain. Every query is tenant
 * scoped by the caller; the repository never infers a tenant from a row.
 */
export class StationsRepository {
  constructor(private readonly db: Database) {}

  async findActiveStation(tenantId: string, stationId: string): Promise<StationRecord | null> {
    const result = await this.db.execute(sql`
      SELECT id::text AS id,
             tenant_id::text AS tenant_id,
             name,
             address,
             phone,
             is_active AS "isActive"
        FROM stations
       WHERE tenant_id = ${tenantId}
         AND id = ${stationId}
         AND is_active = TRUE
    `);
    return this.toRecord(result.rows[0] as Record<string, unknown> | undefined);
  }

  async listActiveStations(tenantId: string): Promise<StationRecord[]> {
    const result = await this.db.execute(sql`
      SELECT id::text AS id,
             tenant_id::text AS tenant_id,
             name,
             address,
             phone,
             is_active AS "isActive"
        FROM stations
       WHERE tenant_id = ${tenantId}
         AND is_active = TRUE
       ORDER BY name
    `);
    return result.rows.map((row) => this.toRecord(row as Record<string, unknown>)).filter((row): row is StationRecord => row !== null);
  }

  private toRecord(row: Record<string, unknown> | undefined): StationRecord | null {
    if (!row || typeof row.id !== 'string' || typeof row.tenant_id !== 'string') return null;
    return {
      id: row.id,
      tenantId: row.tenant_id,
      name: String(row.name ?? ''),
      address: typeof row.address === 'string' ? row.address : null,
      phone: typeof row.phone === 'string' ? row.phone : null,
      isActive: row.isActive === true,
    };
  }
}