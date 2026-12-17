import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FormEvent } from 'react';
import { useNewStation } from '../components/app/stations/useNewStation.ts';
import type { SessionContext } from '../lib/api.ts';

const ctx: SessionContext = { tenantId: 't', stationId: 's', actorRole: 'TENANT_ADMIN', actorEmail: '' };

describe('formulaire nouvelle station', () => {
  it('ne lance aucune mutation pour un champ contenant uniquement des espaces', async () => {
    const runMutation = vi.fn();
    const preventDefault = vi.fn();
    const { result } = renderHook(() => useNewStation(ctx, runMutation));
    act(() => { result.current.setNewStationName('   '); result.current.setNewStationCommune('Abidjan'); });
    await act(async () => result.current.handleCreateStation({ preventDefault } as unknown as FormEvent));
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(runMutation).not.toHaveBeenCalled();
  });
});
