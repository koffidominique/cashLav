import { describe, expect, it, vi } from 'vitest';
import { PostgresMembershipRepository, type SqlExecutor } from '../src/modules/auth/membership-repository.js';

const membershipRow = {
  tenant_id: '11111111-1111-4111-8111-111111111111',
  station_id: '22222222-2222-4222-8222-222222222222',
  station_ids: ['22222222-2222-4222-8222-222222222222'],
  legacy_role: 'STATION_MANAGER',
  current_role: 'MANAGER',
};

describe('legacy PostgreSQL membership repository', () => {
  it('reads roles and permissions from active database memberships, not JWT claims', async () => {
    const calls: string[] = [];
    const sql: SqlExecutor = {
      query: vi.fn(async (text: string) => {
        calls.push(text);
        if (text.includes('FROM permissions p')) return { rows: [{ slug: 'tickets.view' }, { slug: 'foreign.permission' }] };
        if (text.includes('FROM stations s')) return { rows: [{ station_id: membershipRow.station_id }] };
        if (text.includes('FROM erp_memberships em')) return { rows: [membershipRow] };
        return { rows: [] };
      }),
    };
    const repository = new PostgresMembershipRepository(sql);
    const memberships = await repository.listActiveMemberships('33333333-3333-4333-8333-333333333333');
    expect(memberships).toEqual([{ tenantId: membershipRow.tenant_id, stationIds: [membershipRow.station_id], role: 'MANAGER', permissions: ['tickets.view'] }]);
    expect(calls[0]).toContain("tm.status = 'ACTIVE'");
    expect(calls[2]).toContain('user_permission_overrides');
  });

  it('rejects non-UUID auth subjects and does not fall back to email or role claims', async () => {
    const query = vi.fn();
    const repository = new PostgresMembershipRepository({ query });
    await expect(repository.listActiveMemberships('not-a-uuid')).rejects.toThrow();
    expect(query).not.toHaveBeenCalled();
  });

  it('fails closed when the authoritative membership query fails', async () => {
    const repository = new PostgresMembershipRepository({ query: vi.fn().mockRejectedValue(new Error('table unavailable')) });
    await expect(repository.listActiveMemberships('33333333-3333-4333-8333-333333333333')).rejects.toThrow('table unavailable');
  });
});
