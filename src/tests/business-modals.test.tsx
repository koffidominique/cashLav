import React from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BusinessModals } from '../components/app/modals/BusinessModals.tsx';
import type { WorkspaceSnapshot, WashTicket } from '../types/erp.ts';
import type { OrderModalProps } from '../components/order/orderTypes.ts';
type MobileProps = React.ComponentProps<typeof import('../components/MobileNewTicketFlow.tsx').MobileNewTicketFlow>;
type CheckoutProps = React.ComponentProps<typeof import('../components/CashCheckoutModal.tsx').CashCheckoutModal>;
const order = { licensePlate: 'ABC', vehicleModel: 'Car', category: 'BERLINE' as const, clientName: 'A', clientPhone: '+225', packageId: 'pkg-a', extraOptionIds: [] };
const mobileOrder = { ...order, licensePlate: 'XYZ' };

vi.mock('../components/NewTicketModal.tsx', () => ({ NewTicketModal: ({ onClose, onSubmit, defaultBayId }: OrderModalProps) => <div>Desktop {defaultBayId}<button onClick={() => onSubmit(order, 'order-key')}>Soumettre desktop</button><button onClick={onClose}>Fermer desktop</button></div> }));
vi.mock('../components/MobileNewTicketFlow.tsx', () => ({ MobileNewTicketFlow: ({ onClose, onSubmit, defaultPackageId }: MobileProps) => <div>Mobile {defaultPackageId}<button onClick={() => onSubmit(mobileOrder, 'mobile-key')}>Soumettre mobile</button><button onClick={onClose}>Fermer mobile</button></div> }));
vi.mock('../components/CashCheckoutModal.tsx', () => ({ CashCheckoutModal: ({ ticket, onConfirmCash, onQueueOfflineCash, isQueuedOffline, stationName, commune }: CheckoutProps) => <div>{stationName} {commune} {isQueuedOffline ? 'en file' : 'non en file'}<button onClick={() => onConfirmCash(ticket.id, 5000, 'cash-key')}>Confirmer espèces</button><button onClick={() => onQueueOfflineCash(ticket, 5000, 'offline-key')}>Mettre en file</button></div> }));
vi.mock('../components/ReceiptExportModal.tsx', () => ({ ReceiptExportModal: ({ onClose }: { onClose: () => void }) => <button onClick={onClose}>Fermer reçu</button> }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });
const workspace = { activeStationId: 's', stations: [{ id: 's', name: 'Cocody', commune: 'Abidjan' }], cashSessions: [{ status: 'OUVERTE' }] } as WorkspaceSnapshot;
const ticket = { id: 'ticket-a' } as WashTicket;
function props() {
  return {
    workspace, isMobile: false, showNewTicket: false, showMobileNewTicketFlow: false,
    defaultBayId: 'bay-a', defaultPackageId: 'pkg-a', checkoutTicket: null as WashTicket | null,
    receiptData: null, queuedTicketIds: new Set<string>(), onCloseTicket: vi.fn(),
    onCloseMobileTicket: vi.fn(), onCloseCheckout: vi.fn(), onCloseReceipt: vi.fn(),
    onOpenReceipt: vi.fn(), onSubmitOrder: vi.fn().mockResolvedValue(undefined),
    onConfirmCash: vi.fn().mockResolvedValue(undefined), onQueueOfflineCash: vi.fn().mockResolvedValue(undefined),
  };
}

describe('fenêtres métier', () => {
  it('préserve les contrats de commande desktop et mobile', () => {
    const p = { ...props(), isMobile: true, showNewTicket: true, showMobileNewTicketFlow: true };
    render(<BusinessModals {...p} />);
    expect(screen.getByText('Desktop bay-a')).toBeTruthy();
    expect(screen.getByText('Mobile pkg-a')).toBeTruthy();
    fireEvent.click(screen.getByText('Soumettre desktop'));
    fireEvent.click(screen.getByText('Soumettre mobile'));
    expect(p.onSubmitOrder).toHaveBeenCalledWith(order, 'order-key');
    expect(p.onSubmitOrder).toHaveBeenCalledWith(mobileOrder, 'mobile-key');
    fireEvent.click(screen.getByText('Fermer desktop'));
    fireEvent.click(screen.getByText('Fermer mobile'));
    expect(p.onCloseTicket).toHaveBeenCalledOnce();
    expect(p.onCloseMobileTicket).toHaveBeenCalledOnce();
  });

  it('transmet ticket, statut de file et clés aux callbacks espèces', () => {
    const p = { ...props(), checkoutTicket: ticket, queuedTicketIds: new Set(['ticket-a']) };
    render(<BusinessModals {...p} />);
    expect(screen.getByText('Cocody Abidjan en file')).toBeTruthy();
    fireEvent.click(screen.getByText('Confirmer espèces'));
    fireEvent.click(screen.getByText('Mettre en file'));
    expect(p.onConfirmCash).toHaveBeenCalledWith('ticket-a', 5000, 'cash-key');
    expect(p.onQueueOfflineCash).toHaveBeenCalledWith(ticket, 5000, 'offline-key');
  });

  it('ne présente aucune fenêtre métier sans workspace', () => {
    const p = { ...props(), workspace: null, showNewTicket: true, isMobile: true, showMobileNewTicketFlow: true, checkoutTicket: ticket };
    render(<BusinessModals {...p} />);
    expect(screen.queryByText('Soumettre desktop')).toBeNull();
    expect(screen.queryByText('Soumettre mobile')).toBeNull();
    expect(screen.queryByText('Confirmer espèces')).toBeNull();
  });
});
