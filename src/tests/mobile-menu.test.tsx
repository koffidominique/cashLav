import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MobileMenu } from '../components/app/navigation/MobileMenu.tsx';
import { NAV_ITEMS } from '../components/app/navigation/navItems.ts';
import type { WorkspaceSnapshot } from '../types/erp.ts';

vi.mock('../components/PWAInstallButton.tsx', () => ({ PWAInstallButton: () => <span>Installation</span> }));
afterEach(cleanup);

function setup(allowInventoryModule = true) {
  const props = {
    open: true, workspace: { activeStationId: 's', stations: [{ id: 's', name: 'Station', commune: 'Cocody' }], plan: { entitlements: { allowInventoryModule } } } as WorkspaceSnapshot,
    stationId: 's', visibleNavItems: NAV_ITEMS, activeTab: 'dashboard' as const,
    criticalStockCount: 2, isDark: true, onClose: vi.fn(), onStationSwitch: vi.fn(),
    onNavigate: vi.fn(), onLogout: vi.fn(), onToggleDark: vi.fn(),
  };
  render(<MobileMenu {...props} />);
  return props;
}

describe('menu mobile', () => {
  it('transmet navigation, fermeture, thème et déconnexion', () => {
    const p = setup();
    fireEvent.click(screen.getByRole('button', { name: /Plannings & Présences/ }));
    expect(p.onNavigate).toHaveBeenCalledWith('planning');
    expect(p.onClose).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByRole('button', { name: /Mode sombre actif/ }));
    fireEvent.click(screen.getByRole('button', { name: /Déconnexion/ }));
    expect(p.onToggleDark).toHaveBeenCalledOnce();
    expect(p.onLogout).toHaveBeenCalledOnce();
  });

  it('affiche le nombre critique seulement si le module stocks est autorisé', () => {
    setup(false);
    expect(within(screen.getByRole('button', { name: /Stocks Produits/ })).queryByText('2')).toBeNull();
    cleanup();
    setup(true);
    expect(within(screen.getByRole('button', { name: /Stocks Produits/ })).getByText('2')).toBeTruthy();
  });
});
