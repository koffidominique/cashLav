import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App.tsx';

const mocks = vi.hoisted(() => ({ store: {} as Record<string, unknown> }));
vi.mock('../stores/useAuthStore.ts', () => ({ useAuthStore: () => mocks.store }));
vi.mock('../hooks/useAnalyticsEvents.ts', () => ({ useAnalyticsEvents: () => undefined }));
vi.mock('../hooks/useOfflineCashQueue.ts', () => ({ useOfflineCashQueue: () => ({
  items: [], pendingCount: 0, conflictCount: 0, syncedCount: 0, syncing: false,
  queuedTicketIds: new Set(), syncNow: vi.fn(), retryItem: vi.fn(), removeItem: vi.fn(), clearSynced: vi.fn(),
}) }));
vi.mock('../components/LoginView.tsx', () => ({ LoginView: ({ configError, space }: { configError: string; space: string }) =>
  <div>Connexion {space} {configError}</div>,
}));
vi.mock('../components/SuperAdminView.tsx', () => ({ SuperAdminView: ({ onInspectTenant }: { onInspectTenant: (tenant: string, station: string) => void }) => <div>Console SuperAdmin sensible <button onClick={() => onInspectTenant('t2', 's2')}>Inspecter</button></div> }));

vi.mock('../components/CashRegisterView.tsx', () => ({ CashRegisterView: ({ onOpenNewTicket, onOpenCheckout }: { onOpenNewTicket: () => void; onOpenCheckout: (ticket: object) => void }) => <div><button onClick={onOpenNewTicket}>Ouvrir commande test</button><button onClick={() => onOpenCheckout({ id: 'ticket-1' })}>Encaisser test</button></div> }));
vi.mock('../components/NewTicketModal.tsx', () => ({ NewTicketModal: ({ onClose }: { onClose: () => void }) => <div>Commande test <button onClick={onClose}>Fermer commande test</button></div> }));
vi.mock('../components/CashCheckoutModal.tsx', () => ({ CashCheckoutModal: ({ onClose, ticket, stationName, cashSessionOpen }: { onClose: () => void; ticket: { id: string }; stationName: string; cashSessionOpen: boolean }) => <div>Caisse test {ticket.id} {stationName} {cashSessionOpen ? 'ouverte' : 'fermée'} <button onClick={onClose}>Fermer caisse test</button></div> }));
vi.mock('../components/MobileDashboardView.tsx', () => ({ MobileDashboardView: () => null }));
vi.mock('../components/VerticalPowerUpDock.tsx', () => ({ VerticalPowerUpDock: () => null }));

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
  const noop = vi.fn();
  mocks.store = {
    sessionCtx: { tenantId: '', stationId: '', actorRole: 'CASHIER', actorEmail: '' },
    setSessionCtx: noop, workspace: null, setWorkspace: noop, workspaceLoading: false,
    setWorkspaceLoading: noop, workspaceLoadError: 'Données indisponibles', setWorkspaceLoadError: noop,
    analytics: null, setAnalytics: noop, stockAlerts: { activeToasts: [], criticalItems: [], evaluatedItems: [], alertHistory: [], criticalCount: 0, soundEnabled: false, browserPermission: false, toggleSound: noop, requestBrowserPermission: noop, acknowledgeAlert: noop, acknowledgeAll: noop, dismissToast: noop }, period: '7d', setPeriod: noop, scope: 'station', setScope: noop,
    activeTab: 'dashboard', setActiveTab: noop, errorMsg: '', setErrorMsg: noop,
    authConfigured: false, authEmailActionsReady: false, authSignupReady: false,
    authConfigError: '', authReady: true, authSession: null, setAuthSession: noop,
    applyAuthSession: noop, refreshData: noop, space: null, setSpace: noop,
  };
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

function openApp(path = '/') {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}

describe('App : démarrage et contrôle de la console', () => {
  it('affiche le chargement avant la résolution de la session', () => {
    mocks.store.authReady = false;
    openApp();
    expect(screen.getByText('Chargement sécurisé…')).toBeTruthy();
  });

  it('conserve le contexte de connexion admin sans créer de session démo', () => {
    mocks.store.authConfigError = 'Service indisponible';
    openApp('/console');
    expect(screen.getByText(/Connexion admin Service indisponible/)).toBeTruthy();
    expect(screen.queryByText('Console SuperAdmin sensible')).toBeNull();
  });

  it('ne monte pas la console pour une session non superadmin', () => {
    mocks.store.authSession = { accessToken: 'test' };
    mocks.store.activeTab = 'superadmin';
    mocks.store.space = 'admin';
    openApp('/console');
    expect(screen.queryByText('Console SuperAdmin sensible')).toBeNull();
    expect(mocks.store.setActiveTab).toHaveBeenCalledWith('dashboard');
  });

  it('affiche une erreur si les données ne peuvent pas être chargées', () => {
    mocks.store.authSession = { accessToken: 'test' };
    openApp();
    expect(screen.getByText('Données indisponibles')).toBeTruthy();
  });

  it('ouvre et ferme le formulaire de station sans perdre les champs saisis', () => {
    mocks.store.authSession = { accessToken: 'test' };
    mocks.store.sessionCtx = { tenantId: 't', stationId: 's', actorRole: 'TENANT_ADMIN', actorEmail: '' };
    openApp();
    fireEvent.click(screen.getByRole('button', { name: /\+ station/i }));
    fireEvent.change(screen.getByPlaceholderText(/nom \(ex:/i), { target: { value: 'Cocody' } });
    fireEvent.change(screen.getByPlaceholderText(/commune \(ex:/i), { target: { value: 'Abidjan' } });
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: /\+ station/i }));
    expect(screen.getByDisplayValue('Cocody')).toBeTruthy();
    expect(screen.getByDisplayValue('Abidjan')).toBeTruthy();
  });

  it('acquitte et ouvre les stocks depuis une alerte', () => {
    mocks.store.authSession = { accessToken: 'test' };
    const alerts = mocks.store.stockAlerts as { activeToasts: unknown[]; acknowledgeAlert: ReturnType<typeof vi.fn>; dismissToast: ReturnType<typeof vi.fn> };
    alerts.activeToasts = [{ id: 'a1', severity: 'URGENT', stationName: 'Cocody', itemName: 'Savon', quantityMilli: 0, minThresholdMilli: 1000, unit: 'L' }];
    openApp();
    expect(screen.getByText('Savon')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Acquitter' }));
    expect(alerts.acknowledgeAlert).toHaveBeenCalledWith('a1');
    fireEvent.click(screen.getByRole('button', { name: 'Ouvrir Stocks' }));
    expect(mocks.store.setActiveTab).toHaveBeenCalledWith('inventory');
    expect(alerts.dismissToast).toHaveBeenCalledWith('a1');
  });


  it('affiche la console autorisée et ouvre l’espace inspecté', async () => {
    mocks.store.authSession = { accessToken: 'test' };
    mocks.store.sessionCtx = { tenantId: 'admin', stationId: '', actorRole: 'SUPERADMIN', actorEmail: '' };
    mocks.store.space = 'admin';
    mocks.store.activeTab = 'superadmin';
    openApp('/console');
    fireEvent.click(await screen.findByRole('button', { name: 'Inspecter' }));
    expect(mocks.store.setSessionCtx).toHaveBeenCalled();
    expect(mocks.store.setSpace).toHaveBeenCalledWith('app');
    expect(mocks.store.setActiveTab).toHaveBeenCalledWith('dashboard');
  });


  it('ouvre et ferme les fenêtres de commande et d’encaissement de la caisse', async () => {
    mocks.store.authSession = { accessToken: 'test' };
    mocks.store.activeTab = 'cash';
    mocks.store.sessionCtx = { tenantId: 't', stationId: 's', actorRole: 'CASHIER', actorEmail: '' };
    mocks.store.workspace = {
      activeStationId: 's', tenant: { id: 't', name: 'Entreprise', status: 'ACTIVE' },
      stations: [{ id: 's', name: 'Station A', commune: 'Cocody' }],
      cashSessions: [{ id: 'c', status: 'OUVERTE' }],
      plan: { name: 'Pro', entitlements: { allowInventoryModule: false } },
    };
    openApp();
    fireEvent.click(await screen.findByRole('button', { name: 'Ouvrir commande test' }));
    expect(screen.getByText('Commande test')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer commande test' }));
    fireEvent.click(screen.getByRole('button', { name: 'Encaisser test' }));
    expect(screen.getByText(/Caisse test ticket-1 Station A ouverte/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer caisse test' }));
  });

  it('garde les actions du menu mobile : changement de station, navigation et fermeture', () => {
    const width = window.innerWidth;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 600 });
    try {
      mocks.store.authSession = { accessToken: 'test' };
      mocks.store.sessionCtx = { tenantId: 't', stationId: 's', actorRole: 'CASHIER', actorEmail: '' };
      mocks.store.workspace = { activeStationId: 's', stations: [{ id: 's', name: 'Station A', commune: 'Cocody' }, { id: 's2', name: 'Station B', commune: 'Yopougon' }], tenant: { name: 'Entreprise', status: 'ACTIVE' }, plan: { entitlements: { allowInventoryModule: false } } };
      openApp();
      fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
      expect(screen.getByText('Stations, Profils & Modules')).toBeTruthy();
      const selects = screen.getAllByRole('combobox');
      fireEvent.change(selects[selects.length - 1], { target: { value: 's2' } });
      expect(mocks.store.setSessionCtx).toHaveBeenCalled();
      const buttons = screen.getAllByRole('button', { name: /Plannings & Présences/ });
      fireEvent.click(buttons[buttons.length - 1]);
      expect(mocks.store.setActiveTab).toHaveBeenCalledWith('planning');
      fireEvent.click(screen.getByRole('button', { name: 'Menu' }));
      fireEvent.click(screen.getByRole('button', { name: 'Fermer le menu' }));
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: width });
    }
  });

  it('préserve la navigation et le contexte de la barre latérale', () => {
    mocks.store.authSession = { accessToken: 'test' };
    mocks.store.sessionCtx = { tenantId: 't', stationId: 's', actorRole: 'CASHIER', actorEmail: 'caissier@example.test' };
    mocks.store.workspace = { activeStationId: 's', stations: [{ id: 's', name: 'Station A', commune: 'Cocody' }, { id: 's2', name: 'Station B', commune: 'Yopougon' }], tenant: { name: 'Entreprise', status: 'ACTIVE' }, plan: { name: 'Pro', entitlements: { allowInventoryModule: true, maxStations: 5 } } };
    (mocks.store.stockAlerts as { criticalCount: number }).criticalCount = 2;
    mocks.store.activeTab = 'cash';
    openApp();
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).getByTitle('2 stock(s) critique(s)')).toBeTruthy();
    fireEvent.click(within(nav).getByRole('button', { name: /Plannings & Présences/ }));
    expect(mocks.store.setActiveTab).toHaveBeenCalledWith('planning');
    expect(screen.getByText('2/5 sites')).toBeTruthy();
    expect(screen.getByText(/caissier@example.test · CASHIER/)).toBeTruthy();
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 's2' } });
    expect(mocks.store.setSessionCtx).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: /\+ station/i })).toBeNull();
  });

  it('conserve l’en-tête et son action Nouveau lavage selon le contexte', () => {
    mocks.store.authSession = { accessToken: 'test' };
    mocks.store.sessionCtx = { tenantId: 't', stationId: 's', actorRole: 'CASHIER', actorEmail: '' };
    mocks.store.workspace = { activeStationId: 's', stations: [{ id: 's', name: 'Station A', commune: 'Cocody' }], tenant: { name: 'Entreprise', status: 'ACTIVE' }, plan: { name: 'Pro', entitlements: { allowInventoryModule: false, maxStations: 2 } } };
    mocks.store.activeTab = 'cash';
    openApp();
    const header = screen.getByRole('banner');
    expect(within(header).getByText(/Station A · Espèces FCFA/)).toBeTruthy();
    fireEvent.click(within(header).getByRole('button', { name: 'Nouveau lavage' }));
    expect(screen.getByText('Commande test')).toBeTruthy();
  });

  it('désactive Nouveau lavage quand l’entreprise est suspendue', () => {
    mocks.store.authSession = { accessToken: 'test' };
    mocks.store.workspace = { activeStationId: 's', stations: [], tenant: { name: 'Entreprise', status: 'SUSPENDED' }, plan: { name: 'Pro', entitlements: { maxStations: 1 } } };
    mocks.store.activeTab = 'cash';
    openApp();
    expect((within(screen.getByRole('banner')).getByRole('button', { name: 'Nouveau lavage' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('relance le chargement depuis l’écran d’erreur', () => {
    mocks.store.authSession = { accessToken: 'test' };
    const ctx = mocks.store.sessionCtx;
    openApp();
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(mocks.store.setWorkspaceLoading).toHaveBeenCalledWith(true);
    expect(mocks.store.setWorkspaceLoadError).toHaveBeenCalledWith('');
    expect(mocks.store.refreshData).toHaveBeenCalledWith(ctx, 'station', '7d');
  });

  it('affiche le chargement des données et permet de fermer une erreur opérationnelle', () => {
    mocks.store.authSession = { accessToken: 'test' };
    mocks.store.workspaceLoading = true;
    mocks.store.errorMsg = 'Erreur métier test';
    openApp();
    expect(screen.getByRole('status', { name: 'Chargement des données' })).toBeTruthy();
    const msg = screen.getByText('Erreur métier test').parentElement!;
    fireEvent.click(within(msg).getByRole('button', { name: 'Fermer' }));
    expect(mocks.store.setErrorMsg).toHaveBeenCalledWith('');
  });

});
