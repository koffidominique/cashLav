import React from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { isWorkspaceSnapshot, getCachedWorkspace, setCachedWorkspace } from '../lib/api/core.ts';
import { WorkspaceTabsContent } from '../components/app/workspace/WorkspaceTabsContent.tsx';
import { BusinessModals } from '../components/app/modals/BusinessModals.tsx';
import { missingTabDomains } from '../lib/workspaceAccess.ts';
import type { WorkspaceSnapshot } from '../types/erp.ts';

const auth = vi.hoisted(() => ({ current: null as null | { accessToken: string } }));
vi.mock('../lib/auth.ts', () => ({ storedAuth: () => auth.current, refreshAuth: vi.fn() }));
const snapshot = () => ({ tenant: { id: 't', name: 'T', status: 'ACTIVE' }, plan: { name: 'P', entitlements: {} },
  activeStationId: 's', access: { version: 1, stationsComplete: false, redacted: ['customers', 'sms'] }, smsConfig: null,
  stations: [], bays: [], packages: [], options: [], washers: [], tickets: [], cashSessions: [], cashLedger: [],
  inventory: [], customers: [], smsLogs: [], weeklyShifts: [], leaveRequests: [],
}) as unknown as WorkspaceSnapshot;
beforeEach(() => { localStorage.clear(); auth.current = null; });
afterEach(() => { cleanup(); vi.clearAllMocks(); });

it('distingue les domaines masqués des données vides et rejette un marqueur incohérent', () => {
  const ws = snapshot();
  expect(isWorkspaceSnapshot(ws)).toBe(true);
  expect(missingTabDomains(ws, 'clients')).toEqual(['customers']);
  expect(missingTabDomains(ws, 'cash')).toEqual([]);
  expect(isWorkspaceSnapshot({ ...ws, customers: [{ clientName: 'secret' }] })).toBe(false);
  expect(isWorkspaceSnapshot({ ...ws, access: { version: 2, redacted: [] } })).toBe(false);
  expect(isWorkspaceSnapshot({ ...ws, access: undefined })).toBe(false);
});
it('ne montre pas de liste clients vide ni de formulaire de commande quand fidélité est masquée', () => {
  const ws = snapshot();
  const props = { workspace: ws, activeTab: 'clients' } as React.ComponentProps<typeof WorkspaceTabsContent>;
  const page = render(<WorkspaceTabsContent {...props} />);
  expect(screen.getByRole('alert').textContent).toContain('customers');
  page.unmount();
  const modalProps = { workspace: ws, showNewTicket: true, onCloseTicket: vi.fn(), onCloseMobileTicket: vi.fn() } as unknown as React.ComponentProps<typeof BusinessModals>;
  render(<BusinessModals {...modalProps} />);
  expect(screen.getByRole('alert').textContent).toContain('données sont masquées');
});
it('ne restaure pas un cache authentifié potentiellement antérieur à la révocation des droits', () => {
  const ws = snapshot();
  setCachedWorkspace('t', 's', ws);
  expect(getCachedWorkspace('t', 's')).not.toBeNull();
  auth.current = { accessToken: 'token' };
  expect(getCachedWorkspace('t', 's')).toBeNull();
  setCachedWorkspace('t', 's', ws);
  expect(getCachedWorkspace('t', 's')).toBeNull();
});
