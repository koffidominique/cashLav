import { authConfig, clearAuth, hasPendingAuthCallback, restoreAuth } from '../lib/auth.ts';
import type { AuthConfig, AuthSession } from '../lib/auth.ts';
import { isTransientAuthError } from '../lib/authErrors.ts';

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

const RETRY_MAX = 10;
const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 5000;

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffMs(attempt: number): number {
  return Math.min(RETRY_BASE_MS * 2 ** (attempt - 1), RETRY_MAX_MS);
}

async function withRetry<T>(
  fn: () => Promise<T>,
  opts: { maxAttempts: number; baseMs: number; onRetry?: (attempt: number, error: unknown) => void },
): Promise<T> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= opts.maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < opts.maxAttempts && isTransientAuthError(error)) {
        opts.onRetry?.(attempt, error);
        await sleep(Math.min(opts.baseMs * 2 ** (attempt - 1), RETRY_MAX_MS));
      } else {
        throw error;
      }
    }
  }
  throw lastError;
}

/** Do not restore a previous session when the provider or an auth callback is pending.
 *
 * When the backend is still starting up, /api/v1/auth/config and /api/v1/auth/session
 * may fail with a proxy/network error or a 5xx response. Those transient failures
 * are retried with capped exponential backoff so the frontend auto-connects once the
 * backend is ready. Definitive failures (4xx, invalid configuration, pending callback)
 * are not retried.
 */
export async function bootstrapAuth(deps: AuthBootstrapDependencies = dependencies): Promise<{
  config: AuthConfig;
  session: AuthSession | null;
}> {
  const config = await withRetry(
    () => deps.config(),
    {
      maxAttempts: RETRY_MAX,
      baseMs: RETRY_BASE_MS,
      onRetry: (attempt, error) => {
        console.warn(`[authBootstrap] config attempt ${attempt} failed:`, error);
      },
    },
  );
  if (!config.configured || deps.hasCallback()) {
    deps.clear();
    return { config, session: null };
  }
  const session = await withRetry(
    () => deps.restore(),
    {
      maxAttempts: RETRY_MAX,
      baseMs: RETRY_BASE_MS,
      onRetry: (attempt, error) => {
        console.warn(`[authBootstrap] restore attempt ${attempt} failed:`, error);
      },
    },
  );
  return { config, session };
}