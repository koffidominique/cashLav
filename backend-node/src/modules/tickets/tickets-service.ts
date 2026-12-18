import type { Database } from '../../config/database.js';
import { ServiceBase } from '../../lib/service-base.js';
import { TicketsRepository } from '../../repositories/tickets-repository.js';

export interface TicketQueryOptions {
  status?: string;
  limit?: number;
  offset?: number;
}

export class TicketsService extends ServiceBase {
  constructor(private readonly repository: TicketsRepository) {
    super();
  }

  async getTicketsByStation(options: TicketQueryOptions = {}) {
    const tenantId = this.getCurrentTenantId();
    const stationId = this.getCurrentStationId();
    return this.repository.listByStation(tenantId, stationId, options);
  }

  async updateTicketStatus(ticketId: string, status: string): Promise<boolean> {
    const tenantId = this.getCurrentTenantId();
    return this.repository.updateStatus(ticketId, tenantId, status);
  }
}