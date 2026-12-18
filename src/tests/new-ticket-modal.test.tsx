import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { NewTicketModal } from '../components/NewTicketModal.tsx';
import { createWashTicket } from '../lib/api.ts';
import type { SessionContext } from '../lib/api.ts';
import type { WorkspaceSnapshot } from '../types/erp.ts';

vi.mock('../lib/api.ts', async (importOriginal) => ({
  ...await importOriginal<typeof import('../lib/api.ts')>(),
  createWashTicket: vi.fn(),
}));

afterEach(() => { cleanup(); vi.restoreAllMocks(); vi.clearAllMocks(); });

const workspace = {
  activeStationId: 'station-a', stations: [{ id: 'station-a', name: 'Station A' }],
  bays: [{ id: 'bay-a', name: 'Baie A', bayType: 'AUTO', status: 'LIBRE' }],
  washers: [{ id: 'washer-a', fullName: 'Koffi', status: 'DISPONIBLE' }],
  packages: [{ id: 'pkg-a', name: 'Standard', pricesFCFA: { BERLINE: 3000, SUV_4X4: 4000 } }],
  options: [{ id: 'option-a', name: 'Cire', priceFCFA: 500 }],
  customers: [], plan: { entitlements: { allowLoyaltyCRM: true } },
} as unknown as WorkspaceSnapshot;
const ctx: SessionContext = { tenantId: 'tenant-a', stationId: 'station-a', actorRole: 'CASHIER', actorEmail: 'a@example.test' };

describe('NewTicketModal : contrats compatibles', () => {
  it('transmet tous les champs historiques de commande et une clé stable', async () => {
    const onSubmit = vi.fn().mockRejectedValueOnce(new Error('Échec temporaire')).mockResolvedValueOnce(undefined);
    const onClose = vi.fn();
    render(<NewTicketModal workspace={workspace} defaultBayId="bay-a" defaultPackageId="pkg-a" onSubmit={onSubmit} onClose={onClose} />);
    fireEvent.change(screen.getByPlaceholderText('Ex: AA-482-CI'), { target: { value: 'ab-123-ci' } });
    fireEvent.change(screen.getByPlaceholderText('Ex: Toyota RAV4'), { target: { value: 'Toyota' } });
    fireEvent.change(screen.getByPlaceholderText('Ex: M. Konan'), { target: { value: 'Konan' } });
    fireEvent.change(screen.getByDisplayValue('+225'), { target: { value: '0701020304' } });
    fireEvent.click(screen.getByRole('button', { name: /cire/i }));
    fireEvent.click(screen.getByRole('button', { name: /démarrer le lavage/i }));
    expect(await screen.findByText('Échec temporaire')).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /démarrer le lavage/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSubmit).toHaveBeenCalledTimes(2);
    expect(onSubmit.mock.calls[0][0]).toEqual({
      licensePlate: 'AB-123-CI', vehicleModel: 'Toyota', category: 'SUV_4X4', clientName: 'Konan',
      clientPhone: '0701020304', packageId: 'pkg-a', extraOptionIds: ['option-a'], bayId: 'bay-a', washerId: 'washer-a',
    });
    expect(onSubmit.mock.calls[0][1]).toMatch(/^ord-/);
    expect(onSubmit.mock.calls[1][1]).toBe(onSubmit.mock.calls[0][1]);
  });

  it('ne propose pas les laveurs occupés et exige une baie pour les affecter', async () => {
    const mixed = { ...workspace, washers: [...workspace.washers, { id: 'busy', fullName: 'Occupé', status: 'EN_POSTE' }] } as WorkspaceSnapshot;
    const submit = vi.fn();
    render(<NewTicketModal workspace={mixed} onSubmit={submit} onClose={vi.fn()} />);
    expect(screen.queryByRole('option', { name: /Occupé/ })).toBeNull();
    fireEvent.change(screen.getByPlaceholderText('Ex: AA-482-CI'), { target: { value: 'AB-123-CI' } });
    fireEvent.change(screen.getByDisplayValue(/Baie A/), { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: /ajouter à la file/i }));
    expect(await screen.findByText('Choisissez une baie avant d’affecter un laveur.')).toBeTruthy();
    expect(submit).not.toHaveBeenCalled();
  });

  it('préserve le contrat rapide et transmet le contexte à son API', async () => {
    vi.mocked(createWashTicket).mockResolvedValue(workspace);
    const onSuccess = vi.fn();
    const onClose = vi.fn();
    render(<NewTicketModal workspace={workspace} ctx={ctx} onSuccess={onSuccess} onClose={onClose} />);
    fireEvent.change(screen.getByPlaceholderText('Ex: AB123CD'), { target: { value: 'ab123cd' } });
    fireEvent.click(screen.getByRole('button', { name: /créer le ticket/i }));
    await waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(onSuccess).toHaveBeenCalledOnce();
    expect(createWashTicket).toHaveBeenCalledWith(ctx, {
      vehiclePlate: 'AB123CD', vehicleCategory: 'BERLINE', servicePackageId: 'pkg-a', clientName: undefined,
    }, expect.stringMatching(/^tkt-/));
  });

  it('bloque la commande historique hors ligne', () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const onSubmit = vi.fn();
    render(<NewTicketModal workspace={workspace} onSubmit={onSubmit} onClose={vi.fn()} />);
    const submit = screen.getByRole('button', { name: /démarrer le lavage/i }) as HTMLButtonElement;
    expect(submit.disabled).toBe(true);
    fireEvent.click(submit);
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('retrouve un client fidèle et conserve la remise estimée', () => {
    const loyal = {
      ...workspace,
      customers: [{ licensePlate: 'AB-123-CI', vehicleModel: 'Toyota', category: 'BERLINE',
        clientName: 'Awa', clientPhone: '0701020304', washCount: 9 }],
    } as unknown as WorkspaceSnapshot;
    render(<NewTicketModal workspace={loyal} onSubmit={vi.fn()} onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('Ex: AA-482-CI'), { target: { value: 'ab-123-ci' } });
    expect(screen.getByText('10e lavage offert')).toBeTruthy();
    expect(screen.getByDisplayValue('Awa')).toBeTruthy();
    expect(screen.getByDisplayValue('Toyota')).toBeTruthy();
    expect(screen.getByText('0 FCFA')).toBeTruthy();
  });

  it('refuse un numéro ivoirien invalide avant la soumission', async () => {
    const onSubmit = vi.fn();
    render(<NewTicketModal workspace={workspace} onSubmit={onSubmit} onClose={vi.fn()} />);
    fireEvent.change(screen.getByPlaceholderText('Ex: AA-482-CI'), { target: { value: 'AB-123-CI' } });
    fireEvent.change(screen.getByDisplayValue('+225'), { target: { value: '123' } });
    fireEvent.click(screen.getByRole('button', { name: /démarrer le lavage/i }));
    expect(await screen.findByText(/numéro mobile ci invalide/i)).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();
  });

});
