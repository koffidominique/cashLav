import type { PendingAuthTokens } from '../../../lib/auth.ts';

export type AuthCallbackOutcome =
  | { kind: 'none' }
  | { kind: 'error'; message: string }
  | { kind: 'recovery'; accessToken: string }
  | { kind: 'signup'; tokens: PendingAuthTokens };

const CALLBACK_KEYS = ['access_token', 'refresh_token', 'error', 'error_description', 'type'];

export function parseAuthCallbackFromLocation(hash: string, search: string): AuthCallbackOutcome {
  const query = new URLSearchParams(search);
  const params = new URLSearchParams(hash.startsWith('#') ? hash.slice(1) : hash);
  const hasCallback = CALLBACK_KEYS.some((key) => params.has(key) || query.has(key));
  if (!hasCallback) return { kind: 'none' };

  const authError = params.get('error_description') || query.get('error_description');
  const accessToken = params.get('access_token') || query.get('access_token') || '';
  const refreshToken = params.get('refresh_token') || query.get('refresh_token') || '';
  const authType = params.get('type') || query.get('type');

  if (authError || params.get('error') || query.get('error')) {
    return {
      kind: 'error',
      message: 'Le lien e-mail est invalide ou a expiré. Demandez un nouveau lien puis réessayez.',
    };
  }
  if (authType === 'recovery' && accessToken) {
    return { kind: 'recovery', accessToken };
  }
  if (authType === 'signup' && accessToken && refreshToken) {
    return { kind: 'signup', tokens: { accessToken, refreshToken } };
  }
  return { kind: 'error', message: 'Le lien e-mail est incomplet. Demandez un nouveau lien puis réessayez.' };
}
