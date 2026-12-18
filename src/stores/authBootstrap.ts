import { authConfig, clearAuth, hasPendingAuthCallback, restoreAuth } from '../lib/auth.ts';
import type { AuthConfig, AuthSession } from '../lib/auth.ts';

interface AuthBootstrapDependencies {
  config: () => Promise<AuthConfig>;
  hasCallback: () => boolean;
  clear: () => void;
  restore: () => Promise<AuthSession | null>;
}

const dependencies: AuthBootstrapDependencies = {
  config: authConfig,
  hasCallback: hasPendingAuthCallback,
  clear: clearAuth,
  restore: restoreAuth,
};

/** Do not restore a previous session when the provider or an auth callback is pending. */
export async function bootstrapAuth(deps: AuthBootstrapDependencies = dependencies): Promise<{
  config: AuthConfig;
  session: AuthSession | null;
}> {
  const config = await deps.config();
  if (!config.configured || deps.hasCallback()) {
    deps.clear();
    return { config, session: null };
  }
  return { config, session: await deps.restore() };
}
