import type { PendingAuthTokens } from '../types.ts';

const PENDING_SIGNUP_KEY = 'ivoirewash_pending_signup_tokens_v1';
const PENDING_RECOVERY_KEY = 'ivoirewash_pending_recovery_token_v1';

export function isPendingAuthTokens(value: unknown): value is PendingAuthTokens {
  return (
    typeof value === 'object' && value !== null &&
    typeof (value as PendingAuthTokens).accessToken === 'string' &&
    (value as PendingAuthTokens).accessToken.length > 0 &&
    (value as PendingAuthTokens).accessToken.length <= 8192 &&
    typeof (value as PendingAuthTokens).refreshToken === 'string' &&
    (value as PendingAuthTokens).refreshToken.length > 0 &&
    (value as PendingAuthTokens).refreshToken.length <= 4096
  );
}

export function readPendingAuthTokens(): PendingAuthTokens | null {
  try {
    const raw = sessionStorage.getItem(PENDING_SIGNUP_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (isPendingAuthTokens(parsed)) return parsed;
    sessionStorage.removeItem(PENDING_SIGNUP_KEY);
  } catch {
    // Session storage may be unavailable in a strict privacy context.
  }
  return null;
}

export function storePendingAuthTokens(tokens: PendingAuthTokens): void {
  try {
    sessionStorage.setItem(PENDING_SIGNUP_KEY, JSON.stringify(tokens));
  } catch {
    // The in-memory flow still works when browser storage is disabled.
  }
}

export function clearPendingAuthTokens(): void {
  try {
    sessionStorage.removeItem(PENDING_SIGNUP_KEY);
  } catch {
    // Ignore storage failures while clearing short-lived credentials.
  }
}

export function storePendingRecoveryToken(token: string): void {
  try {
    sessionStorage.setItem(PENDING_RECOVERY_KEY, token);
  } catch {
    // The in-memory flow still works when browser storage is disabled.
  }
}

export function readPendingRecoveryToken(): string {
  try {
    const token = sessionStorage.getItem(PENDING_RECOVERY_KEY) ?? '';
    return token.length <= 8192 ? token : '';
  } catch {
    return '';
  }
}

export function clearPendingRecoveryToken(): void {
  try {
    sessionStorage.removeItem(PENDING_RECOVERY_KEY);
  } catch {
    // Ignore storage failures while clearing short-lived credentials.
  }
}
