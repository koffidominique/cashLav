import { ApiError, recordCashPayment, type SessionContext } from './api.ts';
import type { UserRole, WashTicket, WorkspaceSnapshot } from '../types/erp.ts';

export type OfflineQueueStatus = 'PENDING' | 'SYNCING' | 'SYNCED' | 'CONFLICT';

export interface OfflineCashQueueItem {
  idempotencyKey: string;
  tenantId: string;
  stationId: string;
  actorRole: UserRole;
  actorEmail: string;
  ticketId: string;
  ticketNumber: string;
  licensePlate: string;
  vehicleModel: string;
  clientName: string;
  totalFCFA: number;
  cashReceivedFCFA: number;
  changeReturnedFCFA: number;
  status: OfflineQueueStatus;
  createdAt: string;
  lastAttemptAt?: string;
  syncedAt?: string;
  errorMessage?: string;
}

const DB_NAME = 'ivoirewash_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'cash_payments_queue';
const FALLBACK_LS_KEY = 'ivoirewash_offline_cash_queue_fallback_v1';
export const OFFLINE_QUEUE_EVENT = 'ivoirewash:offline-queue-changed';
// Les données de la file contiennent des informations client (nom, plaque, montants).
// Seules les entrées acquittées par le serveur sont purgées automatiquement après 24 h;
// les conflits restent conservés jusqu'à une action explicite de l'utilisateur.
const SYNCED_TTL_MS = 24 * 60 * 60 * 1000;

function isExpired(item: OfflineCashQueueItem, now = Date.now()): boolean {
  const ref = item.syncedAt ?? item.createdAt;
  const age = now - new Date(ref).getTime();
  // Pending work and conflicts are never silently expired; only acknowledged rows may age out.
  if (item.status === 'SYNCED') return age > SYNCED_TTL_MS;
  return false;
}

let memoryFallback: OfflineCashQueueItem[] = [];
let activeSyncPromise: Promise<{ synced: number; conflicts: number; remaining: number }> | null =
  null;

function emitQueueChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
}

function hasIndexedDB(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function readFallback(): OfflineCashQueueItem[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FALLBACK_LS_KEY);
      if (raw) {
        return JSON.parse(raw) as OfflineCashQueueItem[];
      }
    }
  } catch {
    // ignore storage errors
  }
  return [...memoryFallback];
}

function writeFallback(items: OfflineCashQueueItem[]): void {
  memoryFallback = [...items];
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(FALLBACK_LS_KEY, JSON.stringify(items));
    }
  } catch {
    // ignore storage quota errors
  }
}

function openQueueDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = window.indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'idempotencyKey' });
        store.createIndex('by_ticket', 'ticketId', { unique: false });
        store.createIndex('by_tenant', 'tenantId', { unique: false });
        store.createIndex('by_status', 'status', { unique: false });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('Impossible d’ouvrir IndexedDB'));
  });
}

async function idbGetAll(): Promise<OfflineCashQueueItem[]> {
  if (!hasIndexedDB()) {
    return readFallback();
  }
  try {
    const db = await openQueueDB();
    return await new Promise<OfflineCashQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as OfflineCashQueueItem[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Erreur lecture IndexedDB'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return readFallback();
  }
}

async function idbPut(item: OfflineCashQueueItem): Promise<void> {
  if (!hasIndexedDB()) {
    const items = readFallback().filter((i) => i.idempotencyKey !== item.idempotencyKey);
    items.push(item);
    writeFallback(items);
    return;
  }
  try {
    const db = await openQueueDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(item);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Erreur écriture IndexedDB'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    const items = readFallback().filter((i) => i.idempotencyKey !== item.idempotencyKey);
    items.push(item);
    writeFallback(items);
  }
}

async function idbDelete(idempotencyKey: string): Promise<void> {
  if (!hasIndexedDB()) {
    writeFallback(readFallback().filter((i) => i.idempotencyKey !== idempotencyKey));
    return;
  }
  try {
    const db = await openQueueDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(idempotencyKey);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Erreur suppression IndexedDB'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    writeFallback(readFallback().filter((i) => i.idempotencyKey !== idempotencyKey));
  }
}

export async function listOfflineCashQueue(scope?: Pick<SessionContext, 'tenantId' | 'stationId' | 'actorEmail'>): Promise<OfflineCashQueueItem[]> {
  await purgeExpiredOfflineItems();
  if (!scope) return [];
  const all = await idbGetAll();
  const filtered = all.filter((item) => canSyncOfflineItemForContext(item, scope));
  return filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** Purge silencieuse des entrées expirées (SYNCED > 24 h, CONFLICT > 7 j). */
export async function purgeExpiredOfflineItems(): Promise<number> {
  const all = await idbGetAll();
  const expired = all.filter((item) => isExpired(item));
  for (const item of expired) {
    await idbDelete(item.idempotencyKey);
  }
  if (expired.length > 0) {
    emitQueueChanged();
  }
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
    (item) =>
      item.ticketId === input.ticket.id &&
      (item.status === 'PENDING' || item.status === 'SYNCING')
  );
  if (activeDuplicate) {
    throw new Error(
      `Le ticket ${input.ticket.ticketNumber} est déjà en attente dans la file IndexedDB.`
    );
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
    errorMessage: undefined,
  });
  emitQueueChanged();
}

export async function removeOfflineQueueItem(idempotencyKey: string): Promise<void> {
  await idbDelete(idempotencyKey);
  emitQueueChanged();
}

export async function clearSyncedOfflineItems(scope?: Pick<SessionContext, 'tenantId' | 'stationId' | 'actorEmail'>): Promise<void> {
  if (!scope) return;
  const all = await idbGetAll();
  const targets = all.filter(
    (item) => item.status === 'SYNCED' && (!scope || canSyncOfflineItemForContext(item, scope))
  );
  for (const item of targets) {
    await idbDelete(item.idempotencyKey);
  }
  if (targets.length > 0) {
    emitQueueChanged();
  }
}

export function isNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status >= 500;
  }
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message : String(err);
  return /Connexion réseau interrompue|Failed to fetch|NetworkError|Load failed|fetch/i.test(msg);
}

export function canSyncOfflineItemForContext(item: OfflineCashQueueItem, ctx: Pick<SessionContext, 'tenantId' | 'stationId' | 'actorEmail'>): boolean {
  return item.tenantId === ctx.tenantId && item.stationId === ctx.stationId &&
    item.actorEmail.trim().toLowerCase() === ctx.actorEmail.trim().toLowerCase();
}

export async function syncOfflineCashQueue(
  ctx: Pick<SessionContext, 'tenantId' | 'stationId' | 'actorEmail'>,
  onWorkspaceUpdated?: (ws: WorkspaceSnapshot) => void
): Promise<{ synced: number; conflicts: number; remaining: number }> {
  if (activeSyncPromise) {
    return activeSyncPromise;
  }

  activeSyncPromise = (async () => {
    const all = await idbGetAll();
    const pendingFifo = all
      .filter((item) => (item.status === 'PENDING' || item.status === 'SYNCING') && canSyncOfflineItemForContext(item, ctx))
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      return { synced: 0, conflicts: 0, remaining: pendingFifo.length };
    }

    let synced = 0;
    let conflicts = 0;

    for (const item of pendingFifo) {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        break;
      }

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
          {
            ticketId: item.ticketId,
            cashReceivedFCFA: item.cashReceivedFCFA,
          },
          item.idempotencyKey
        );

        await idbPut({
          ...syncingItem,
          status: 'SYNCED',
          syncedAt: new Date().toISOString(),
          errorMessage: undefined,
        });
        emitQueueChanged();
        synced += 1;
        onWorkspaceUpdated?.(ws);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Erreur synchronisation';
        if (isNetworkError(err)) {
          await idbPut({
            ...syncingItem,
            status: 'PENDING',
            errorMessage: 'Réseau instable — nouvelle tentative automatique dès reconnexion.',
          });
          emitQueueChanged();
          break;
        } else {
          await idbPut({
            ...syncingItem,
            status: 'CONFLICT',
            errorMessage: msg,
          });
          emitQueueChanged();
          conflicts += 1;
        }
      }
    }

    const after = await idbGetAll();
    const remaining = after.filter(
      (item) => item.status === 'PENDING' || item.status === 'SYNCING'
    ).length;

    return { synced, conflicts, remaining };
  })();

  try {
    return await activeSyncPromise;
  } finally {
    activeSyncPromise = null;
  }
}
