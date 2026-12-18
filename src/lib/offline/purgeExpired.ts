import { emitQueueChanged, idbDelete, idbGetAll, isExpired } from './queueStorage.ts';

export async function purgeExpiredOfflineItems(): Promise<number> {
  const all = await idbGetAll();
  const expired = all.filter((item) => isExpired(item));
  for (const item of expired) {
    await idbDelete(item.idempotencyKey);
  }
  if (expired.length > 0) emitQueueChanged();
  return expired.length;
}

