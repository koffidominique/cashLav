import { ApiError } from '../api.ts';

export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status >= 500;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /Connexion réseau interrompue|Failed to fetch|NetworkError|Load failed|fetch/i.test(msg);
}

