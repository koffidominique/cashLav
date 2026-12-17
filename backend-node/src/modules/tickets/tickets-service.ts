import { sql } from "drizzle-orm";
import type { Database } from "../../config/database.js";
import { ServiceBase } from "../../lib/service-base.js";
import { assertPresent, assertPositive } from "../../lib/validation.js";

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

export class TicketsService extends ServiceBase {
  constructor(private readonly db: Database) {
    super();
  }

  async getTicketsByStation(options: TicketQueryOptions = {}): Promise<TicketRow[]> {
    const tenantId = this.getCurrentTenantId();
    const stationId = this.getCurrentStationId();

    assertPresent(tenantId, "tenantId");
    if (options.limit !== undefined) {
      assertPositive(options.limit, "limit");
    }

    const conditions: string[] = ["tenant_id = $1"];
    const params: unknown[] = [tenantId];

    if (stationId) {
      conditions.push("station_id = $2");
      params.push(stationId);
    }

    if (options.status) {
      conditions.push("status = $" + (params.length + 1));
      params.push(options.status);
    }

    const limit = options.limit ?? 50;
    const offset = options.offset ?? 0;

    const result = await this.db.execute(sql`
      SELECT id, ticket_number, station_id, status, total_fcfa, created_at
      FROM wash_tickets
      WHERE ${sql.raw(conditions.join(" AND "))}
      ORDER BY created_at DESC
      LIMIT ${limit} OFFSET ${offset}
    `);

    return (result.rows as unknown[]) as TicketRow[];
  }

  async updateTicketStatus(ticketId: string, status: string): Promise<boolean> {
    const tenantId = this.getCurrentTenantId();
    assertPresent(ticketId, "ticketId");
    assertPresent(status, "status");

    const result = await this.db.execute(sql`
      UPDATE wash_tickets
      SET status = ${status}, updated_at = now()
      WHERE id = ${ticketId} AND tenant_id = ${tenantId}
      RETURNING id
    `);

    return (result.rowCount ?? 0) > 0;
  }
}
