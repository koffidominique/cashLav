import { ApiError, recordCashPayment, type SessionContext } from './api.ts';
import type { WashTicket, WorkspaceSnapshot } from '../types/erp.ts';
import {
  canSyncOfflineItemForContext,
  computeNextRetryAt,
  emitQueueChanged,
  idbDelete,
  idbGetAll,
  idbPut,
  isExpired,
  isReadyForRetry,
  OFFLINE_QUEUE_EVENT,
  type OfflineCashQueueItem,
  type OfflineQueueStatus,
} from './offline/queueStorage.ts';

export {
  canSyncOfflineItemForContext,
  OFFLINE_QUEUE_EVENT,
  type OfflineCashQueueItem,
  type OfflineQueueStatus,
};

let activeSyncPromise: Promise<{ synced: number; conflicts: number; remaining: number }> | null =
  null;

export async function listOfflineCashQueue(
  scope?: Pick<SessionContext, 'tenantId' | 'stationId' | 'actorEmail'>,
): Promise<OfflineCashQueueItem[]> {
  await purgeExpiredOfflineItems();
  if (!scope) return [];
  const all = await idbGetAll();
  return all
    .filter((item) => canSyncOfflineItemForContext(item, scope))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export async function purgeExpiredOfflineItems(): Promise<number> {
  const all = await idbGetAll();
  const expired = all.filter((item) => isExpired(item));
  for (const item of expired) {
    await idbDelete(item.idempotencyKey);
  }
  if (expired.length > 0) emitQueueChanged();
  return expired.length;
}

export async function enqueueOfflineCashPayment(input: {
  ctx: SessionContext;
  ticket: WashTicket;
  cashReceivedFCFA: number;
  idempotencyKey: string;
}): Promise<OfflineCashQueueItem> {
  const received = Math.round(input.cashReceivedFCFA);
  if (!Number.isFinite(received) || received < input.ticket.totalFCFA) {
    throw new Error('Le montant reçu en espèces est inférieur au total dû.');
  }

  const existing = await idbGetAll();
  const activeDuplicate = existing.find(
    (item) => item.ticketId === input.ticket.id && (item.status === 'PENDING' || item.status === 'SYNCING')
  );
  if (activeDuplicate) {
    throw new Error(`Le ticket ${input.ticket.ticketNumber} est déjà en attente dans la file IndexedDB.`);
  }

  const item: OfflineCashQueueItem = {
    idempotencyKey: input.idempotencyKey,
    tenantId: input.ctx.tenantId,
    stationId: input.ctx.stationId,
    actorRole: input.ctx.actorRole,
    actorEmail: input.ctx.actorEmail,
    ticketId: input.ticket.id,
    ticketNumber: input.ticket.ticketNumber,
    licensePlate: input.ticket.licensePlate,
    vehicleModel: input.ticket.vehicleModel,
    clientName: input.ticket.clientName,
    totalFCFA: input.ticket.totalFCFA,
    cashReceivedFCFA: received,
    changeReturnedFCFA: Math.max(0, received - input.ticket.totalFCFA),
    status: 'PENDING',
    retryCount: 0,
    createdAt: new Date().toISOString(),
  };

  await idbPut(item);
  emitQueueChanged();
  return item;
}

export async function retryConflictItem(idempotencyKey: string): Promise<void> {
  const all = await idbGetAll();
  const target = all.find((item) => item.idempotencyKey === idempotencyKey);
  if (!target) return;
  await idbPut({
    ...target,
    status: 'PENDING',
    nextRetryAt: undefined,
    errorMessage: undefined,
  });
  emitQueueChanged();
}

export async function removeOfflineQueueItem(idempotencyKey: string): Promise<void> {
  await idbDelete(idempotencyKey);
  emitQueueChanged();
}

export async function clearSyncedOfflineItems(
  scope?: Pick<SessionContext, 'tenantId' | 'stationId' | 'actorEmail'>,
): Promise<void> {
  if (!scope) return;
  const all = await idbGetAll();
  const targets = all.filter(
    (item) => item.status === 'SYNCED' && canSyncOfflineItemForContext(item, scope)
  );
  for (const item of targets) {
    await idbDelete(item.idempotencyKey);
  }
  if (targets.length > 0) emitQueueChanged();
}

export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) return err.status >= 500;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /Connexion réseau interrompue|Failed to fetch|NetworkError|Load failed|fetch/i.test(msg);
}

export async function syncOfflineCashQueue(
  ctx: Pick<SessionContext, 'tenantId' | 'stationId' | 'actorEmail'>,
  onWorkspaceUpdated?: (ws: WorkspaceSnapshot) => void,
  options?: { force?: boolean },
): Promise<{ synced: number; conflicts: number; remaining: number }> {
  if (activeSyncPromise) return activeSyncPromise;

  activeSyncPromise = (async () => {
    const force = Boolean(options?.force);
    const all = await idbGetAll();
    const pendingFifo = all
      .filter((item) => canSyncOfflineItemForContext(item, ctx) && isReadyForRetry(item, force))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { synced: 0, conflicts: 0, remaining: pendingFifo.length };
    }

    let synced = 0;
    let conflicts = 0;

    for (const item of pendingFifo) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) break;

      const syncingItem: OfflineCashQueueItem = {
        ...item,
        status: 'SYNCING',
        lastAttemptAt: new Date().toISOString(),
      };
      await idbPut(syncingItem);
      emitQueueChanged();

      try {
        const ws = await recordCashPayment(
          {
            tenantId: ctx.tenantId,
            stationId: ctx.stationId,
            actorRole: item.actorRole,
            actorEmail: ctx.actorEmail,
          },
          { ticketId: item.ticketId, cashReceivedFCFA: item.cashReceivedFCFA },
          item.idempotencyKey
        );

        await idbPut({
          ...syncingItem,
          status: 'SYNCED',
          syncedAt: new Date().toISOString(),
          nextRetryAt: undefined,
          errorMessage: undefined,
        });
        emitQueueChanged();
        synced += 1;
        onWorkspaceUpdated?.(ws);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur synchronisation';
        if (isNetworkError(err)) {
          const nextRetryCount = (syncingItem.retryCount ?? 0) + 1;
          await idbPut({
            ...syncingItem,
            status: 'PENDING',
            retryCount: nextRetryCount,
            nextRetryAt: computeNextRetryAt(nextRetryCount),
            errorMessage:
              nextRetryCount >= 3
                ? `Échecs réseau répétés (${nextRetryCount} tentatives) — nouvelle tentative auto ou synchro manuelle.`
                : 'Réseau instable — nouvelle tentative automatique dès reconnexion.',
          });
          emitQueueChanged();
          break;
        } else {
          await idbPut({
            ...syncingItem,
            status: 'CONFLICT',
            retryCount: (syncingItem.retryCount ?? 0) + 1,
            errorMessage: msg,
          });
          emitQueueChanged();
          conflicts += 1;
        }
      }
    }

    const after = await idbGetAll();
    const remaining = after.filter(
      (item) =>
        canSyncOfflineItemForContext(item, ctx) &&
        (item.status === 'PENDING' || item.status === 'SYNCING')
    ).length;

    return { synced, conflicts, remaining };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}
