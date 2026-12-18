import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useOnlineStatus } from './useOnlineStatus.ts';
import {
  clearSyncedOfflineItems,
  listOfflineCashQueue,
  OFFLINE_QUEUE_EVENT,
  removeOfflineQueueItem,
  retryConflictItem,
  syncOfflineCashQueue,
  type OfflineCashQueueItem,
} from '../lib/offlineCashQueue.ts';
import type { WorkspaceSnapshot } from '../types/erp.ts';
import type { SessionContext } from '../lib/api.ts';

export function useOfflineCashQueue(
  session?: SessionContext,
  onWorkspaceSynced?: (ws: WorkspaceSnapshot) => void
) {
  const tenantId = session?.tenantId;
  const isOnline = useOnlineStatus();
  const [items, setItems] = useState<OfflineCashQueueItem[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncResult, setLastSyncResult] = useState<{
    synced: number;
    conflicts: number;
    at: string;
  } | null>(null);

  const callbackRef = useRef(onWorkspaceSynced);
  callbackRef.current = onWorkspaceSynced;

  const refreshQueue = useCallback(async () => {
    const list = await listOfflineCashQueue(session);
    setItems(list);
    return list;
  }, [session]);

  const syncNow = useCallback(async (force = true) => {
    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { synced: 0, conflicts: 0, remaining: items.filter((i) => i.status === 'PENDING').length };
    }
    setSyncing(true);
    try {
      if (!session) return { synced: 0, conflicts: 0, remaining: items.filter((i) => i.status === 'PENDING' || i.status === 'SYNCING').length };
      const res = await syncOfflineCashQueue(session, (ws) => callbackRef.current?.(ws), { force });
      if (res.synced > 0 || res.conflicts > 0) {
        setLastSyncResult({
          synced: res.synced,
          conflicts: res.conflicts,
          at: new Date().toISOString(),
        });
      }
      await refreshQueue();
      return res;
    } finally {
      setSyncing(false);
    }
  }, [items, refreshQueue, session]);

  useEffect(() => {
    refreshQueue();
  }, [refreshQueue]);

  useEffect(() => {
    const onQueueEvent = () => {
      refreshQueue();
    };
    window.addEventListener(OFFLINE_QUEUE_EVENT, onQueueEvent);
    return () => window.removeEventListener(OFFLINE_QUEUE_EVENT, onQueueEvent);
  }, [refreshQueue]);

  useEffect(() => {
    if (!isOnline) return;
    let cancelled = false;
    (async () => {
      const list = await listOfflineCashQueue(session);
      const hasPending = list.some((i) => i.status === 'PENDING' || i.status === 'SYNCING');
      if (hasPending && !cancelled) {
        await syncNow();
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isOnline, tenantId, syncNow]);

  const pendingItems = useMemo(
    () => items.filter((i) => i.status === 'PENDING' || i.status === 'SYNCING'),
    [items]
  );
  const conflictItems = useMemo(() => items.filter((i) => i.status === 'CONFLICT'), [items]);
  const syncedItems = useMemo(() => items.filter((i) => i.status === 'SYNCED'), [items]);

  const queuedTicketIds = useMemo(() => {
    const ids = new Set<string>();
    for (const item of pendingItems) {
      ids.add(item.ticketId);
    }
    return ids;
  }, [pendingItems]);

  const retryItem = useCallback(
    async (idempotencyKey: string) => {
      await retryConflictItem(idempotencyKey);
      await refreshQueue();
      if (typeof navigator === 'undefined' || navigator.onLine) {
        await syncNow();
      }
    },
    [refreshQueue, syncNow]
  );

  const removeItem = useCallback(
    async (idempotencyKey: string) => {
      await removeOfflineQueueItem(idempotencyKey);
      await refreshQueue();
    },
    [refreshQueue]
  );

  const clearSynced = useCallback(async () => {
    await clearSyncedOfflineItems(session);
    await refreshQueue();
  }, [session, refreshQueue]);

  return {
    items,
    pendingItems,
    conflictItems,
    syncedItems,
    pendingCount: pendingItems.length,
    conflictCount: conflictItems.length,
    syncedCount: syncedItems.length,
    queuedTicketIds,
    syncing,
    lastSyncResult,
    syncNow,
    retryItem,
    removeItem,
    clearSynced,
  };
}
