import type { WorkspaceDomain, WorkspaceSnapshot } from '../types/erp.ts';
import type { NavTab } from '../components/app/navigation/navItems.ts';

export const ALL_WORKSPACE_DOMAINS: WorkspaceDomain[] = [
  'tickets', 'catalog', 'washers', 'cash', 'inventory', 'planning', 'sms', 'customers',
];
const TAB_DOMAINS: Record<NavTab, WorkspaceDomain[]> = {
  dashboard: ['tickets', 'catalog', 'washers', 'cash', 'inventory'],
  bays: ['tickets', 'catalog', 'washers', 'sms'],
  cash: ['tickets', 'catalog', 'washers', 'cash'],
  washers: ['tickets', 'washers', 'cash'],
  planning: ['washers', 'planning'],
  inventory: ['inventory'],
  clients: ['catalog', 'customers'],
  settings: ALL_WORKSPACE_DOMAINS,
  superadmin: [],
};
export const TICKET_DOMAINS: WorkspaceDomain[] = ['tickets', 'catalog', 'washers', 'customers', 'inventory'];
export const CHECKOUT_DOMAINS: WorkspaceDomain[] = ['tickets', 'catalog', 'washers', 'cash'];

/** Legacy Express snapshots have no redaction marker and preserve their previous contract. */
export function missingDomains(workspace: WorkspaceSnapshot, required: readonly WorkspaceDomain[]): WorkspaceDomain[] {
  const redacted = workspace.access?.redacted ?? [];
  return required.filter(domain => redacted.includes(domain));
}
export function missingTabDomains(workspace: WorkspaceSnapshot, tab: NavTab): WorkspaceDomain[] {
  return missingDomains(workspace, TAB_DOMAINS[tab]);
}
