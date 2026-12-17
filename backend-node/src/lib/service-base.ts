import { getRequestContext } from './request-context.js';
import { ForbiddenError } from './validation.js';

export abstract class ServiceBase {
  protected getCurrentTenantId(): string {
    const context = getRequestContext();
    const tenantId = context?.tenantId;
    if (!tenantId) {
      throw new ForbiddenError('Tenant context required');
    }
    return tenantId;
  }

  protected getCurrentStationId(): string | null {
    const context = getRequestContext();
    return context?.stationId ?? null;
  }

  protected requireStationId(): string {
    const stationId = this.getCurrentStationId();
    if (!stationId) {
      throw new ForbiddenError('Station context required');
    }
    return stationId;
  }

  protected getCurrentUserId(): string | null {
    const context = getRequestContext();
    return context?.userId ?? null;
  }
}
