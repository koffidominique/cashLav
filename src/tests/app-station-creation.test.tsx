import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import App from '../App.tsx';
import { createStation, fetchAnalyticsOverview, isWorkspaceSnapshot } from '../lib/api.ts';
import type { WorkspaceSnapshot, AnalyticsOverview } from '../types/erp.ts';

const mocks = vi.hoisted(() => ({ store: {} as Record<string, unknown> }));
vi.mock('../stores/useAuthStore.ts', () => ({ useAuthStore: () => mocks.store }));
vi.mock('../hooks/useAnalyticsEvents.ts', () => ({ useAnalyticsEvents: () => undefined }));
vi.mock('../hooks/useOfflineCashQueue.ts', () => ({ useOfflineCashQueue: () => ({ items: [], pendingCount: 0, conflictCount: 0, syncedCount: 0, syncing: false, queuedTicketIds: new Set(), syncNow: vi.fn(), retryItem: vi.fn(), removeItem: vi.fn(), clearSynced: vi.fn() }) }));
vi.mock('../lib/api.ts', async (importOriginal) => ({ ...await importOriginal<typeof import('../lib/api.ts')>(), createStation: vi.fn(), fetchAnalyticsOverview: vi.fn(), isWorkspaceSnapshot: vi.fn(() => true) }));
const ctx = { tenantId: 'tenant', stationId: 'station', actorRole: 'TENANT_ADMIN', actorEmail: '' } as const;

beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', { configurable: true, value: () => ({ matches: false, addListener: vi.fn(), removeListener: vi.fn(), addEventListener: vi.fn(), removeEventListener: vi.fn() }) });
  const noop = vi.fn();
  mocks.store = { sessionCtx: ctx, setSessionCtx: noop, workspace: null, setWorkspace: vi.fn(), workspaceLoading: false, setWorkspaceLoading: noop, workspaceLoadError: '', setWorkspaceLoadError: noop, analytics: null, setAnalytics: noop, stockAlerts: { activeToasts: [], criticalCount: 0 }, period: '7d', setPeriod: noop, scope: 'ALL', setScope: noop, activeTab: 'dashboard', setActiveTab: noop, errorMsg: '', setErrorMsg: vi.fn(), authReady: true, authSession: { accessToken: 'test' }, setAuthSession: noop, applyAuthSession: noop, refreshData: noop, space: null, setSpace: noop };
  vi.mocked(fetchAnalyticsOverview).mockResolvedValue({} as AnalyticsOverview);
});
afterEach(() => { cleanup(); vi.resetAllMocks(); });

function fillForm() {
  fireEvent.click(screen.getByRole('button', { name: '+ Station' }));
  fireEvent.change(screen.getByPlaceholderText(/Nom \(ex:/), { target: { value: '  Cocody  ' } });
  fireEvent.change(screen.getByPlaceholderText(/Commune \(ex:/), { target: { value: '  Abidjan  ' } });
  fireEvent.click(screen.getByRole('button', { name: 'Créer la station' }));
}

describe('création de station dans App', () => {
  it('transmet les champs nettoyés et réinitialise le formulaire après succès', async () => {
    const result = { activeStationId: 'station' } as WorkspaceSnapshot;
    vi.mocked(createStation).mockResolvedValue(result);
    render(<MemoryRouter><App /></MemoryRouter>);
    fillForm();
    await waitFor(() => expect(mocks.store.setWorkspace).toHaveBeenCalledWith(result));
    expect(createStation).toHaveBeenCalledWith(ctx, { name: 'Cocody', commune: 'Abidjan' });
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Créer la station' })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: '+ Station' }));
    expect((screen.getByPlaceholderText(/Nom \(ex:/) as HTMLInputElement).value).toBe('');
  });

  it('conserve la saisie si la création échoue', async () => {
    vi.mocked(createStation).mockRejectedValue(new Error('Refus serveur'));
    render(<MemoryRouter><App /></MemoryRouter>);
    fillForm();
    await waitFor(() => expect(mocks.store.setErrorMsg).toHaveBeenCalledWith('Refus serveur'));
    expect((screen.getByPlaceholderText(/Nom \(ex:/) as HTMLInputElement).value).toBe('  Cocody  ');
    expect(screen.getByRole('button', { name: 'Créer la station' })).toBeTruthy();
  });

  it('refuse un workspace incomplet et conserve le formulaire', async () => {
    vi.mocked(createStation).mockResolvedValue({} as WorkspaceSnapshot);
    vi.mocked(isWorkspaceSnapshot).mockReturnValue(false);
    render(<MemoryRouter><App /></MemoryRouter>);
    fillForm();
    await waitFor(() => expect(mocks.store.setErrorMsg).toHaveBeenCalledWith('Le serveur a renvoyé un espace incomplet. Rechargez les données avant de continuer.'));
    expect(mocks.store.setWorkspace).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Créer la station' })).toBeTruthy();
  });

  it('ne signale pas une mutation réussie comme échouée si analytics échoue', async () => {
    const result = { activeStationId: 'station' } as WorkspaceSnapshot;
    vi.mocked(createStation).mockResolvedValue(result);
    vi.mocked(fetchAnalyticsOverview).mockRejectedValue(new Error('Analytics indisponible'));
    render(<MemoryRouter><App /></MemoryRouter>);
    fillForm();
    await waitFor(() => expect(mocks.store.setWorkspace).toHaveBeenCalledWith(result));
    await waitFor(() => expect(mocks.store.setAnalytics).toHaveBeenCalledWith(null));
    expect(mocks.store.setErrorMsg).not.toHaveBeenCalledWith('Analytics indisponible');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Créer la station' })).toBeNull());
  });

});
