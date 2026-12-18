import { describe, expect, it, vi } from 'vitest';
import { bootstrapAuth } from '../../src/stores/authBootstrap.ts';

const configured = { configured: true, emailActionsReady: true, signupReady: true };
const session = {
  accessToken: 'token', refreshToken: 'refresh', expiresAt: 1, email: 'a@example.test',
  tenantId: 'tenant', stationId: 'station', actorRole: 'CASHIER' as const,
};

function setup(config = configured, callback = false) {
  return {
    config: vi.fn(async () => config),
    hasCallback: vi.fn(() => callback),
    clear: vi.fn(),
    restore: vi.fn(async () => session),
  };
}

describe('frontend auth bootstrap', () => {
  it('restores only after the provider is configured', async () => {
    const deps = setup();
    expect(await bootstrapAuth(deps)).toEqual({ config: configured, session });
    expect(deps.restore).toHaveBeenCalledOnce();
    expect(deps.clear).not.toHaveBeenCalled();
  });

  it('clears the old session for an unconfigured provider or pending callback', async () => {
    for (const deps of [setup({ ...configured, configured: false }), setup(configured, true)]) {
      expect((await bootstrapAuth(deps)).session).toBeNull();
      expect(deps.clear).toHaveBeenCalledOnce();
      expect(deps.restore).not.toHaveBeenCalled();
    }
  });

  it('propagates provider errors without inventing a session', async () => {
    const deps = setup();
    deps.config.mockRejectedValue(new Error('offline'));
    await expect(bootstrapAuth(deps)).rejects.toThrow('offline');
    expect(deps.restore).not.toHaveBeenCalled();
  });
});
