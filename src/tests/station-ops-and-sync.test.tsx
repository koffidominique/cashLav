import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { computeBaySla } from '../features/bays/utils/baySla.ts';
import { StationComparisonCard } from '../features/analytics/components/StationComparisonCard.tsx';
import { enqueueOfflineCashPayment, listOfflineCashQueue, syncOfflineCashQueue } from '../lib/offlineCashQueue.ts';
import * as api from '../lib/api.ts';
import type { SessionContext, WashTicket } from '../types/erp.ts';

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('alertes SLA baies, comparateur multi-stations et file hors ligne', () => {
  it('détecte les dépassements SLA et approches de délai sur une baie occupée', () => {
    const now = new Date('2026-04-01T10:35:00.000Z').getTime();
    expect(computeBaySla('2026-04-01T10:20:00.000Z', 30, now).level).toBe('OK');
    expect(computeBaySla('2026-04-01T10:08:00.000Z', 30, now).level).toBe('WARNING');
    const overdue = computeBaySla('2026-04-01T09:58:00.000Z', 30, now);
    expect(overdue.level).toBe('OVERDUE');
    expect(overdue.overrunMinutes).toBe(7);
  });

  it('affiche le comparateur multi-stations et permet la bascule de site', () => {
    const onSelectStation = vi.fn();
    render(
      <StationComparisonCard
        activeStationId="st-1"
        onSelectStation={onSelectStation}
        stations={[
          {
            stationId: 'st-1',
            stationName: 'Cocody Riviera',
            commune: 'Cocody',
            washCount: 12,
            cashInFCFA: 60000,
            refundsFCFA: 0,
            expensesFCFA: 5000,
            netCashFCFA: 55000,
            activeBays: 2,
            totalBays: 4,
            drawerBalanceFCFA: 55000,
            cashSessionOpen: true,
          },
          {
            stationId: 'st-2',
            stationName: 'Marcory Zone 4',
            commune: 'Marcory',
            washCount: 18,
            cashInFCFA: 95000,
            refundsFCFA: 0,
            expensesFCFA: 10000,
            netCashFCFA: 85000,
            activeBays: 3,
            totalBays: 4,
            drawerBalanceFCFA: 85000,
            cashSessionOpen: true,
          },
        ]}
      />
    );

    expect(screen.getByText(/comparateur multi-stations/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /marcory zone 4/i }));
    expect(onSelectStation).toHaveBeenCalledWith('st-2');
  });

  it('incrémente retryCount et planifie un backoff lors d’une erreur réseau', async () => {
    const ctx: SessionContext = {
      tenantId: 'tenant-1',
      stationId: 'st-1',
      actorRole: 'CASHIER',
      actorEmail: 'caisse@ivoire.ci',
    };
    const ticket = {
      id: 'tk-off-1',
      ticketNumber: 'T-900',
      licensePlate: 'CC-999-DD',
      vehicleModel: 'Hyundai Tucson',
      clientName: 'Awa Touré',
      totalFCFA: 5000,
    } as WashTicket;

    await enqueueOfflineCashPayment({
      ctx,
      ticket,
      cashReceivedFCFA: 5000,
      idempotencyKey: 'idem-off-1',
    });

    vi.spyOn(api, 'recordCashPayment').mockRejectedValue(new TypeError('Failed to fetch'));
    const res = await syncOfflineCashQueue(ctx);
    expect(res.synced).toBe(0);
    expect(res.remaining).toBe(1);

    const queue = await listOfflineCashQueue(ctx);
    expect(queue[0]?.retryCount).toBe(1);
    expect(queue[0]?.nextRetryAt).toBeTruthy();
    expect(queue[0]?.status).toBe('PENDING');
  });
});
