import { describe, expect, it, vi } from 'vitest';
import { bootstrapAuth } from '../../src/stores/authBootstrap.ts';
import { AuthUnavailableError } from '../../src/lib/authErrors.ts';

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

  it('retries transient bootstrap failures and recovers', async () => {
    let attempts = 0;
    const deps = {
      config: vi.fn(async () => {
        attempts += 1;
        if (attempts < 3) throw new AuthUnavailableError('proxy unavailable', { status: 502 });
        return configured;
      }),
      hasCallback: vi.fn(() => false),
      clear: vi.fn(),
      restore: vi.fn(async () => session),
    };

    await expect(bootstrapAuth(deps)).resolves.toEqual({ config: configured, session });
    expect(deps.config).toHaveBeenCalledTimes(3);
    expect(deps.restore).toHaveBeenCalledTimes(1);
  });

  it('retries transient session restore failures', async () => {
    let attempts = 0;
    const deps = {
      config: vi.fn(async () => configured),
      hasCallback: vi.fn(() => false),
      clear: vi.fn(),
      restore: vi.fn(async () => {
        attempts += 1;
        if (attempts === 1) throw new AuthUnavailableError('session unavailable', { status: 503 });
        return session;
      }),
    };

    await expect(bootstrapAuth(deps)).resolves.toEqual({ config: configured, session });
    expect(deps.restore).toHaveBeenCalledTimes(2);
  });

  it('propagates provider errors without inventing a session', async () => {
    const deps = setup();
    deps.config.mockRejectedValue(new Error('offline'));
    await expect(bootstrapAuth(deps)).rejects.toThrow('offline');
    expect(deps.restore).not.toHaveBeenCalled();
    expect(deps.config).toHaveBeenCalledTimes(1);
  });
});
