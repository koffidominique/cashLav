import { expect, it, vi } from 'vitest';
import type { Container } from '../src/container.js';
import type { ScopedRequest } from '../src/routes/cash-support.js';
import { withCashWorkspace } from '../src/routes/cash-workspace.js';
import { PERMISSIONS } from '../src/modules/authorization/rbac.js';

it('ne transforme jamais un paiement confirmé en échec si le workspace est indisponible', async () => {
  const getWorkspace = vi.fn().mockRejectedValue(new Error('database unavailable'));
  const container = { workspaceService: { getWorkspace } } as unknown as Container;
  const request = { tenantId: 'tenant', stationId: 'station', membership: {
    tenantId: 'tenant', stationIds: ['station'], permissions: [...PERMISSIONS], role: 'OWNER',
  }, log: { warn: vi.fn() } } as unknown as ScopedRequest;
  const result = await withCashWorkspace(container, request, { paymentId: 'paid' });
  expect(result).toEqual({ paymentId: 'paid', workspaceRefreshRequired: true });
  getWorkspace.mockResolvedValue({ activeStationId: 'station' });
  expect(await withCashWorkspace(container, request, { paymentId: 'paid' }))
    .toEqual({ paymentId: 'paid', workspace: { activeStationId: 'station' } });
  request.membership!.permissions = ['cash.collect'];
  getWorkspace.mockClear();
  expect(await withCashWorkspace(container, request, { paymentId: 'paid' }))
    .toEqual({ paymentId: 'paid', workspaceRefreshRequired: true });
  expect(getWorkspace).not.toHaveBeenCalled();
});
