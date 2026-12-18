import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { CashRegisterView } from '../components/CashRegisterView.tsx';
import type { CashRegisterViewProps } from '../components/cashRegisterContract.ts';
import type { WorkspaceSnapshot } from '../types/erp.ts';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function props(): CashRegisterViewProps {
  const workspace = {
    activeStationId: 'station-a', stations: [], cashSessions: [], cashLedger: [],
    tickets: [], washers: [], plan: { entitlements: { allowCompensatingRefunds: false } },
  } as unknown as WorkspaceSnapshot;
  return {
    workspace,
    sessionCtx: { tenantId: 'tenant-a', stationId: 'station-a', actorRole: 'CASHIER', actorEmail: 'cashier@example.test' },
    actorRole: 'CASHIER',
    onOpenRegister: vi.fn(), onAddExpense: vi.fn(), onRefund: vi.fn(),
    onCloseRegister: vi.fn(), onOpenCheckout: vi.fn(), onOpenReceipt: vi.fn(),
    onOpenNewTicket: vi.fn(),
  };
}

describe('caisse — navigation vers un nouveau ticket', () => {
  it('transmet le clic au gestionnaire fourni sans lancer une opération financière', () => {
    const input = props();
    render(<CashRegisterView {...input} />);
    fireEvent.click(screen.getByRole('button', { name: /nouveau ticket de lavage/i }));
    expect(input.onOpenNewTicket).toHaveBeenCalledOnce();
    expect(input.onOpenRegister).not.toHaveBeenCalled();
    expect(input.onAddExpense).not.toHaveBeenCalled();
    expect(input.onRefund).not.toHaveBeenCalled();
    expect(input.onCloseRegister).not.toHaveBeenCalled();
  });

  it('transmet le fond initial et une clé d’idempotence à l’ouverture', async () => {
    const input = props();
    render(<CashRegisterView {...input} />);
    fireEvent.change(screen.getByRole('spinbutton', { name: /fond de caisse initial/i }), { target: { value: '30000' } });
    fireEvent.click(screen.getByRole('button', { name: /ouvrir la caisse/i }));
    await waitFor(() => expect(input.onOpenRegister).toHaveBeenCalledOnce());
    expect(input.onOpenRegister).toHaveBeenCalledWith(30000, expect.stringMatching(/^open-station-a-/));
    expect(await screen.findByText(/session de caisse espèces ouverte et journalisée/i)).toBeTruthy();
  });

  it('affiche l’erreur du serveur au lieu de confirmer une ouverture échouée', async () => {
    const input = props();
    input.onOpenRegister = vi.fn().mockRejectedValue(new Error('Caisse indisponible'));
    render(<CashRegisterView {...input} />);
    fireEvent.click(screen.getByRole('button', { name: /ouvrir la caisse/i }));
    expect(await screen.findByText('Caisse indisponible')).toBeTruthy();
    expect(screen.queryByText(/session de caisse espèces ouverte et journalisée/i)).toBeNull();
  });

  it('empêche l’ouverture hors ligne', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const input = props();
    render(<CashRegisterView {...input} />);
    const button = screen.getByRole('button', { name: /ouvrir la caisse/i }) as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    fireEvent.click(button);
    expect(input.onOpenRegister).not.toHaveBeenCalled();
    expect(screen.getByText(/toute opération de caisse est bloquée/i)).toBeTruthy();
  });

});
