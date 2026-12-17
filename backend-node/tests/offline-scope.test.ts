import { describe, expect, it } from 'vitest';
import { canSyncOfflineItemForContext, type OfflineCashQueueItem } from '../../src/lib/offlineCashQueue.ts';

const queuedItem: OfflineCashQueueItem = {
  idempotencyKey: 'pay-a', tenantId: 'tenant-a', stationId: 'station-a',
  actorRole: 'CASHIER', actorEmail: 'cashier@example.test', ticketId: 'ticket-a',
  ticketNumber: 'T-1', licensePlate: 'AB-1234', vehicleModel: 'Sedan', clientName: 'Client',
  totalFCFA: 1000, cashReceivedFCFA: 1000, changeReturnedFCFA: 0, status: 'PENDING',
  createdAt: '2026-01-01T00:00:00.000Z',
};

describe('offline queue account and scope isolation', () => {
  it('only syncs under the same tenant, station, and account email', () => {
    expect(canSyncOfflineItemForContext(queuedItem, {
      tenantId: 'tenant-a', stationId: 'station-a', actorEmail: 'cashier@example.test',
    })).toBe(true);
    expect(canSyncOfflineItemForContext(queuedItem, {
      tenantId: 'tenant-b', stationId: 'station-a', actorEmail: 'cashier@example.test',
    })).toBe(false);
    expect(canSyncOfflineItemForContext(queuedItem, {
      tenantId: 'tenant-a', stationId: 'station-b', actorEmail: 'cashier@example.test',
    })).toBe(false);
    expect(canSyncOfflineItemForContext(queuedItem, {
      tenantId: 'tenant-a', stationId: 'station-a', actorEmail: 'other@example.test',
    })).toBe(false);
    expect(canSyncOfflineItemForContext(queuedItem, {
      tenantId: 'tenant-a', stationId: 'station-a', actorEmail: ' CASHIER@EXAMPLE.TEST ',
    })).toBe(true);
  });
});
