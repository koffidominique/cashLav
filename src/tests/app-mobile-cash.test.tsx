import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App.tsx';

const mocks = vi.hoisted(() => ({ store: {} as Record<string, unknown> }));
vi.mock('../stores/useAuthStore.ts', () => ({ useAuthStore: () => mocks.store }));
vi.mock('../hooks/useAnalyticsEvents.ts', () => ({ useAnalyticsEvents: () => undefined }));
vi.mock('../hooks/useOfflineCashQueue.ts', () => ({ useOfflineCashQueue: () => ({ items: [], pendingCount: 0, conflictCount: 0, syncedCount: 0, syncing: false, queuedTicketIds: new Set(['queued']), syncNow: vi.fn(), retryItem: vi.fn(), removeItem: vi.fn(), clearSynced: vi.fn() }) }));
vi.mock('../components/MobileCashRegister.tsx', () => ({ MobileCashRegister: ({ onOpenCheckout, queuedTicketIds, actorRole }: { onOpenCheckout: (ticket: object) => void; queuedTicketIds: Set<string>; actorRole: string }) => <div>Caisse mobile {actorRole} {queuedTicketIds.has('queued') ? 'en file' : 'vide'}<button onClick={() => onOpenCheckout({ id: 'ticket-mobile' })}>Encaisser mobile</button></div> }));
vi.mock('../components/CashCheckoutModal.tsx', () => ({ CashCheckoutModal: ({ ticket, onClose }: { ticket: { id: string }; onClose: () => void }) => <button onClick={onClose}>Fermer {ticket.id}</button> }));
vi.mock('../components/VerticalPowerUpDock.tsx', () => ({ VerticalPowerUpDock: () => null }));

afterEach(() => { cleanup(); vi.clearAllMocks(); });
describe('caisse mobile dans App', () => {
  it('transmet le rôle et la file, puis ouvre et ferme l’encaissement', () => {
    const width = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 600 });
    Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
    const noop = vi.fn();
    mocks.store = {
      sessionCtx: { tenantId: 't', stationId: 's', actorRole: 'CASHIER', actorEmail: '' },
      setSessionCtx: noop, workspace: { activeStationId: 's', stations: [{ id: 's', name: 'Station', commune: 'Cocody' }], tenant: { status: 'ACTIVE' }, plan: { name: 'Pro', entitlements: { maxStations: 1 } }, cashSessions: [] }, setWorkspace: noop, workspaceLoading: false, setWorkspaceLoading: noop, workspaceLoadError: '', setWorkspaceLoadError: noop,
      analytics: null, setAnalytics: noop, stockAlerts: { activeToasts: [], criticalCount: 0 }, period: '7d', setPeriod: noop, scope: 'station', setScope: noop, activeTab: 'cash', setActiveTab: noop, errorMsg: '', setErrorMsg: noop,
      authReady: true, authSession: { accessToken: 'test' }, setAuthSession: noop, applyAuthSession: noop, refreshData: noop, space: null, setSpace: noop,
    };
    try {
      render(<MemoryRouter><App /></MemoryRouter>);
      expect(screen.getByText('Caisse mobile CASHIER en file')).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: 'Encaisser mobile' }));
      fireEvent.click(screen.getByRole('button', { name: 'Fermer ticket-mobile' }));
    } finally { Object.defineProperty(window, 'innerWidth', { configurable: true, value: width }); }
  });
});
