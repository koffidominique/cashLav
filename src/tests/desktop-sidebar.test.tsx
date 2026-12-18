import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { DesktopSidebar } from '../components/app/navigation/DesktopSidebar.tsx';
import { NAV_ITEMS } from '../components/app/navigation/navItems.ts';
import type { SessionContext } from '../lib/api.ts';
import type { WorkspaceSnapshot } from '../types/erp.ts';

vi.mock('../components/PWAInstallButton.tsx', () => ({ PWAInstallButton: () => <span>Installation</span> }));
afterEach(cleanup);

function setup(role: SessionContext['actorRole'], online: boolean, inventory: boolean) {
  const props = {
    workspace: { activeStationId: 's', stations: [{ id: 's', name: 'Station', commune: 'Cocody' }, { id: 's2', name: 'Autre', commune: 'Treichville' }], tenant: { name: 'Entreprise' }, plan: { name: 'Pro', entitlements: { allowInventoryModule: inventory, maxStations: 3 } } } as WorkspaceSnapshot,
    sessionCtx: { tenantId: 't', stationId: 's', actorRole: role, actorEmail: 'test@example.test' } as SessionContext,
    visibleNavItems: NAV_ITEMS, activeTab: 'cash' as const, criticalStockCount: 2, isOnline: online,
    isDark: true, onNewStation: vi.fn(), onStationSwitch: vi.fn(), onNavigate: vi.fn(), onLogout: vi.fn(), onToggleDark: vi.fn(),
  };
  render(<DesktopSidebar {...props} />);
  return props;
}

describe('barre latérale desktop', () => {
  it('conserve les actions du contexte, du thème et de session', () => {
    const p = setup('TENANT_ADMIN', true, true);
    fireEvent.click(screen.getByRole('button', { name: '+ Station' }));
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 's2' } });
    fireEvent.click(screen.getByRole('button', { name: /Mode sombre actif/ }));
    fireEvent.click(screen.getByRole('button', { name: /Déconnexion/ }));
    expect(p.onNewStation).toHaveBeenCalledOnce();
    expect(p.onStationSwitch).toHaveBeenCalledWith('s2');
    expect(p.onToggleDark).toHaveBeenCalledOnce();
    expect(p.onLogout).toHaveBeenCalledOnce();
  });

  it('désactive la création hors ligne et conditionne le badge au module', () => {
    setup('TENANT_ADMIN', false, false);
    expect((screen.getByRole('button', { name: '+ Station' }) as HTMLButtonElement).disabled).toBe(true);
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    expect(within(nav).queryByTitle('2 stock(s) critique(s)')).toBeNull();
  });

  it('anime le badge de stock critique avec une pulsation subtile lorsque des alertes sont actives', () => {
    setup('TENANT_ADMIN', true, true);
    const nav = screen.getByRole('navigation', { name: 'Navigation principale' });
    const badge = within(nav).getByTitle('2 stock(s) critique(s)');
    expect(badge.textContent).toContain('2');
    expect(badge.getAttribute('data-critical-pulse')).toBe('on');
  });
});
