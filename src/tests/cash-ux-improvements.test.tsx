import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CashCheckoutModal } from '../components/CashCheckoutModal.tsx';
import { CashVarianceBanner } from '../features/cash/components/CashVarianceBanner.tsx';
import { computeCashVariance, computeCountedFromDenoms } from '../features/cash/utils/cashCalculations.ts';
import type { SessionContext, WashTicket, WorkspaceSnapshot } from '../types/erp.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const sessionCtx: SessionContext = {
  tenantId: 'tenant-1',
  stationId: 'st-1',
  actorRole: 'CASHIER',
  actorEmail: 'caisse@ivoire.ci',
};

const ticket: WashTicket = {
  id: 'tk-1',
  tenantId: 'tenant-1',
  stationId: 'st-1',
  ticketNumber: 'T-001',
  licensePlate: 'AA-123-BB',
  vehicleModel: 'Toyota RAV4',
  category: 'SUV_4X4',
  clientName: 'Konan Yao',
  clientPhone: '0700000000',
  packageId: 'pkg-1',
  packageName: 'Lavage Complet',
  extraOptions: [],
  status: 'PRET_A_ENCAISSER',
  basePriceFCFA: 4500,
  optionsPriceFCFA: 0,
  discountFCFA: 0,
  totalFCFA: 4500,
  isLoyaltyFree: false,
  washerCommissionFCFA: 1350,
  createdAt: '2026-04-01T10:00:00.000Z',
};

const workspace = {
  activeStationId: 'st-1',
  stations: [{ id: 'st-1', name: 'Cocody Riviera', code: 'COC', commune: 'Cocody' }],
  cashSessions: [{ id: 'sess-1', stationId: 'st-1', status: 'OUVERTE' }],
  tenant: { name: 'IvoireWash' },
  washers: [],
} as unknown as WorkspaceSnapshot;

describe('calculs caisse FCFA & écart de clôture', () => {
  it('additionne exactement le billetage CFA et qualifie les écarts', () => {
    expect(
      computeCountedFromDenoms({ b10000: 2, b5000: 1, b2000: 2, b1000: 1, b500: 1, coins: 350 })
    ).toBe(30850);

    expect(computeCashVariance(25000, 25000).severity).toBe('ok');
    expect(computeCashVariance(24800, 25000).severity).toBe('warn');
    expect(computeCashVariance(23000, 25000).severity).toBe('critical');
  });

  it('affiche les alertes d’écart dans CashVarianceBanner', () => {
    const { rerender } = render(<CashVarianceBanner countedFCFA={25000} expectedFCFA={25000} />);
    expect(screen.getByText(/caisse équilibrée/i)).toBeTruthy();

    rerender(<CashVarianceBanner countedFCFA={22500} expectedFCFA={25000} />);
    expect(screen.getByText(/écart critique/i)).toBeTruthy();
    expect(screen.getByText(/-2[\s\u202f]500\s*FCFA/)).toBeTruthy();
  });

  it('permet la saisie rapide FCFA (+1000, +500, Effacer, Compte exact) à l’encaissement', async () => {
    const onConfirmPayment = vi.fn().mockResolvedValue(workspace);
    render(
      <CashCheckoutModal
        ticket={ticket}
        workspace={workspace}
        sessionCtx={sessionCtx}
        onClose={vi.fn()}
        onConfirmPayment={onConfirmPayment}
        onQueuedOffline={vi.fn()}
        onOpenReceipt={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Effacer' }));
    expect(screen.getByText(/reste à recevoir/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /^\+5[\s\u202f]000$/ }));
    expect(screen.getByText(/monnaie à rendre/i)).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: /compte exact/i }));
    fireEvent.click(screen.getByRole('button', { name: /^\+1[\s\u202f]000$/ }));
    fireEvent.click(screen.getByRole('button', { name: /confirmer encaissement espèces/i }));

    await waitFor(() => expect(onConfirmPayment).toHaveBeenCalledOnce());
    expect(onConfirmPayment).toHaveBeenCalledWith(5500, expect.stringMatching(/^pay-tk-1-/));
  });
});
