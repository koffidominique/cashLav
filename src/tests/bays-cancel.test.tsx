import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { BaysQueueView } from '../components/BaysQueueView.tsx';
import type { WorkspaceSnapshot } from '../types/erp.ts';

afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const ticket = (over: Record<string, unknown>) => ({
  id: 't', ticketNumber: 'TK1', licensePlate: 'AB-123-CI', vehicleModel: 'RAV4', category: 'SUV_4X4',
  clientName: 'Client', clientPhone: '+2250701020304', packageId: 'pkg', packageName: 'Standard',
  extraOptions: [], basePriceFCFA: 5000, optionsPriceFCFA: 0, discountFCFA: 0, totalFCFA: 5000,
  isLoyaltyFree: false, status: 'EN_ATTENTE', createdAt: '2026-01-01T00:00:00.000Z', ...over,
});

const workspace = {
  activeStationId: 'station-a',
  stations: [{ id: 'station-a', name: 'Station A' }],
  tenant: { id: 'tenant-a', name: 'Tenant' },
  plan: { code: 'STARTER', name: 'Starter', entitlements: {} },
  bays: [
    { id: 'bay-1', name: 'Baie 1', bayType: 'STANDARD', status: 'OCCUPEE', currentTicketId: 'tkt-1' },
    { id: 'bay-2', name: 'Baie 2', bayType: 'STANDARD', status: 'LIBRE' },
  ],
  washers: [{ id: 'w1', fullName: 'Koffi', status: 'EN_POSTE' }],
  packages: [{ id: 'pkg', name: 'Standard', durationMinutes: 30, pricesFCFA: { SUV_4X4: 5000 } }],
  options: [], customers: [], cashSessions: [], cashLedger: [], inventory: [],
  smsLogs: [], weeklyShifts: [], leaveRequests: [],
  smsConfig: { tenantId: 'tenant-a', enabled: false, provider: 'ORANGE_CI_SMS', senderId: 'TEST',
    templateText: '{client}', costPerSmsFCFA: 25, simulateFailureRatePercent: 0, updatedAt: '2026-01-01T00:00:00.000Z' },
  tickets: [
    ticket({ id: 'tkt-1', status: 'EN_LAVAGE', bayId: 'bay-1', washerId: 'w1', startedAt: '2026-01-01T00:00:00.000Z' }),
    ticket({ id: 'tkt-2', status: 'EN_ATTENTE' }),
    ticket({ id: 'tkt-3', status: 'PRET_A_ENCAISSER' }),
  ],
} as unknown as WorkspaceSnapshot;

const noop = async () => {};

describe('annulation d’un ticket depuis le cockpit', () => {
  it('propose l’annulation depuis la baie, la file et les tickets prêts', async () => {
    const onTransition = vi.fn().mockResolvedValue(undefined);
    render(
      <BaysQueueView workspace={workspace} onNewTicketInBay={noop} onTransitionStatus={onTransition}
        onToggleBayMaintenance={noop} onOpenCheckout={noop} onOpenReceipt={noop} onSendSms={noop} />,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Annuler le ticket' }));
    await waitFor(() => expect(onTransition).toHaveBeenCalledWith(
      'tkt-1', { status: 'ANNULE', cancelReason: 'Annulé depuis la baie' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler le ticket en attente' }));
    await waitFor(() => expect(onTransition).toHaveBeenCalledWith(
      'tkt-2', { status: 'ANNULE', cancelReason: 'Annulé depuis la file' }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler le ticket prêt' }));
    await waitFor(() => expect(onTransition).toHaveBeenCalledWith(
      'tkt-3', { status: 'ANNULE', cancelReason: 'Annulé avant encaissement' }));
    expect(onTransition).toHaveBeenCalledTimes(3);
  });

  it('désactive les actions hors ligne', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    render(
      <BaysQueueView workspace={workspace} onNewTicketInBay={noop} onTransitionStatus={vi.fn()}
        onToggleBayMaintenance={noop} onOpenCheckout={noop} onOpenReceipt={noop} onSendSms={noop} />,
    );
    const cancel = screen.getByRole('button', { name: 'Annuler le ticket' }) as HTMLButtonElement;
    expect(cancel.disabled).toBe(true);
    fireEvent.click(cancel);
    expect(cancel.disabled).toBe(true);
  });
});
