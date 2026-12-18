import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { AppHeader } from '../components/app/navigation/AppHeader.tsx';
import type { WorkspaceSnapshot } from '../types/erp.ts';

const workspace = { activeStationId: 's', stations: [{ id: 's', name: 'Cocody' }], tenant: { name: 'Entreprise', status: 'ACTIVE' } } as WorkspaceSnapshot;
afterEach(cleanup);

describe('en-tête applicatif', () => {
  it('transmet les actions Power-Up et nouveau lavage', () => {
    const onOpenPowerUp = vi.fn();
    const onNewTicket = vi.fn();
    render(<AppHeader workspace={workspace} activeTab="cash" isOnline onOpenPowerUp={onOpenPowerUp} onNewTicket={onNewTicket} />);
    expect(screen.getByText('Caisse & Grand livre')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir Power-Up Services Primordiaux' }));
    fireEvent.click(screen.getByRole('button', { name: 'Nouveau lavage' }));
    expect(onOpenPowerUp).toHaveBeenCalledOnce();
    expect(onNewTicket).toHaveBeenCalledOnce();
  });

  it('désactive la création hors ligne ou sans workspace', () => {
    const onNewTicket = vi.fn();
    const { rerender } = render(<AppHeader workspace={workspace} activeTab="cash" isOnline={false} onOpenPowerUp={vi.fn()} onNewTicket={onNewTicket} />);
    const ticketButton = screen.getByRole('button', { name: 'Nouveau lavage' }) as HTMLButtonElement;
    expect(ticketButton.disabled).toBe(true);
    fireEvent.click(ticketButton);
    expect(onNewTicket).not.toHaveBeenCalled();
    rerender(<AppHeader workspace={null} activeTab="cash" isOnline onOpenPowerUp={vi.fn()} onNewTicket={onNewTicket} />);
    expect((screen.getByRole('button', { name: 'Nouveau lavage' }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.queryByRole('button', { name: 'Ouvrir Power-Up Services Primordiaux' })).toBeNull();
  });

  it('masque les actions métier dans la console superadmin', () => {
    render(<AppHeader workspace={workspace} activeTab="superadmin" isOnline onOpenPowerUp={vi.fn()} onNewTicket={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Nouveau lavage' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Ouvrir Power-Up Services Primordiaux' })).toBeNull();
  });
});
