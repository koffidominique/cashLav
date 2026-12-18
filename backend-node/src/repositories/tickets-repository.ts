import { sql, type SQL } from 'drizzle-orm';
import type { Database } from '../config/database.js';

export interface TicketQueryOptions {
  status?: string;
  limit?: number;
  offset?: number;
}

export interface TicketRow {
  id: string;
  ticket_number: string;
  station_id: string;
  status: string;
  total_fcfa: number;
  created_at: Date;
}

/**
 * Read queries for wash tickets. The transactional creation path lives in
 * `modules/tickets/tickets-service-tx.ts` because it requires an explicit
 * transaction and idempotency handling.
 */
export class TicketsRepository {
  constructor(private readonly db: Database) {}

  async listByStation(
    tenantId: string,
    stationId: string | null,
    options: TicketQueryOptions = {},
  ): Promise<TicketRow[]> {
    const conditions: SQL[] = [sql`tenant_id = ${tenantId}`];
    if (stationId) conditions.push(sql`station_id = ${stationId}`);
    if (options.status) conditions.push(sql`status = ${options.status}`);

    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;
    if (!Number.isInteger(limit) || limit <= 0) throw new Error('limit must be a positive integer');
    if (!Number.isInteger(offset) || offset < 0) throw new Error('offset must be a non-negative integer');

    const result = await this.db.execute(sql`
      SELECT id, ticket_number, station_id, status, total_fcfa, created_at
        FROM wash_tickets
       WHERE ${sql.join(conditions, sql` AND `)}
       ORDER BY created_at DESC
       LIMIT ${limit} OFFSET ${offset}
    `);
    return result.rows as unknown as TicketRow[];
  }

  async updateStatus(ticketId: string, tenantId: string, status: string): Promise<boolean> {
    const result = await this.db.execute(sql`
      UPDATE wash_tickets
         SET status = ${status}
       WHERE id = ${ticketId}
         AND tenant_id = ${tenantId}
       RETURNING id
    `);
    return result.rows.length > 0;
  }
}