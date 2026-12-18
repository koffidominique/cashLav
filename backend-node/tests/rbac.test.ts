import { describe, expect, it } from 'vitest';
import { authorize, canonicalRole, mayManagePermissions, type ActorMembership } from '../src/modules/authorization/rbac.js';

const owner: ActorMembership = {
  userId: 'owner-user', tenantId: 'tenant-a', stationIds: ['station-a'], role: 'OWNER', active: true,
  permissions: ['permissions.manage', 'tickets.view'],
};
const manager: ActorMembership = {
  userId: 'manager-user', tenantId: 'tenant-a', stationIds: ['station-a'], role: 'MANAGER', active: true,
  permissions: ['tickets.view'],
};

describe('authorization policy', () => {
  it('maps historical role names without elevating unknown roles', () => {
    expect(canonicalRole('TENANT_ADMIN')).toBe('OWNER');
    expect(canonicalRole('STATION_MANAGER')).toBe('MANAGER');
    expect(canonicalRole('root')).toBeNull();
  });

  it('requires active membership, current permission and matching tenant/station', () => {
    expect(authorize(manager, 'tickets.view', { tenantId: 'tenant-a', stationId: 'station-a' }).allowed).toBe(true);
    expect(authorize(manager, 'cash.close', { tenantId: 'tenant-a', stationId: 'station-a' }).reason).toBe('PERMISSION_DENIED');
    expect(authorize(manager, 'tickets.view', { tenantId: 'tenant-b', stationId: 'station-a' }).reason).toBe('TENANT_MISMATCH');
    expect(authorize(manager, 'tickets.view', { tenantId: 'tenant-a', stationId: 'station-b' }).reason).toBe('STATION_MISMATCH');
    expect(authorize(manager, 'tickets.view', { tenantId: 'tenant-a' }).reason).toBe('STATION_MISMATCH');
    expect(authorize({ ...manager, stationIds: [] }, 'tickets.view', { tenantId: 'tenant-a', stationId: 'station-a' }).reason).toBe('STATION_MISMATCH');
    expect(authorize(owner, 'tickets.view', { tenantId: 'tenant-a', stationId: 'station-b' }).reason).toBe('STATION_MISMATCH');
    expect(authorize({ ...owner, stationIds: [] }, 'tickets.view', { tenantId: 'tenant-a', stationId: 'station-a' }).reason).toBe('STATION_MISMATCH');
    expect(authorize({ ...manager, active: false }, 'tickets.view', { tenantId: 'tenant-a' }).reason).toBe('INACTIVE');
  });

  it('allows OWNER to manage collaborator grants only inside its tenant scope', () => {
    const cashier = { userId: 'cashier', tenantId: 'tenant-a', stationIds: ['station-a'], role: 'CASHIER' as const, active: true };
    expect(mayManagePermissions(owner, cashier, ['tickets.view', 'cash.collect'])).toBe(true);
    expect(mayManagePermissions(manager, cashier, ['tickets.view'])).toBe(false);
    expect(mayManagePermissions(owner, { ...cashier, tenantId: 'tenant-b' }, ['tickets.view'])).toBe(false);
    expect(mayManagePermissions(owner, { ...cashier, role: 'OWNER' }, ['tickets.view'])).toBe(false);
    expect(mayManagePermissions(owner, { ...cashier, userId: owner.userId }, ['tickets.view'])).toBe(false);
  });

  it('forbids global privilege grants even from an OWNER', () => {
    const cashier = { userId: 'cashier', tenantId: 'tenant-a', stationIds: ['station-a'], role: 'CASHIER' as const, active: true };
    expect(mayManagePermissions(owner, cashier, ['superadmin.manage'])).toBe(false);
    expect(mayManagePermissions(owner, cashier, ['not.a.real.permission'])).toBe(false);
  });
});
