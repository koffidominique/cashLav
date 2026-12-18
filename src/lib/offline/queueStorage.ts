import type { SessionContext } from '../api.ts';
import type { UserRole } from '../../types/erp.ts';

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
  nextRetryAt?: string;
  retryCount?: number;
  syncedAt?: string;
  errorMessage?: string;
}

const DB_NAME = 'ivoirewash_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'cash_payments_queue';
const FALLBACK_LS_KEY = 'ivoirewash_offline_cash_queue_fallback_v1';
const SYNCED_TTL_MS = 24 * 60 * 60 * 1000;
const STALE_SYNCING_MS = 2 * 60 * 1000;
export const OFFLINE_QUEUE_EVENT = 'ivoirewash:offline-queue-changed';

let memoryFallback: OfflineCashQueueItem[] = [];

export function emitQueueChanged(): void {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
    window.dispatchEvent(new CustomEvent(OFFLINE_QUEUE_EVENT));
  }
}

export function isExpired(item: OfflineCashQueueItem, now = Date.now()): boolean {
  const ref = item.syncedAt ?? item.createdAt;
  const age = now - new Date(ref).getTime();
  return item.status === 'SYNCED' && age > SYNCED_TTL_MS;
}

export function computeNextRetryAt(retryCount: number, now = Date.now()): string {
  const delayMs = Math.min(120_000, 3_000 * Math.pow(2, Math.max(0, retryCount - 1)));
  return new Date(now + delayMs).toISOString();
}

export function isReadyForRetry(item: OfflineCashQueueItem, force = false, now = Date.now()): boolean {
  if (item.status === 'SYNCING') {
    const ref = item.lastAttemptAt ?? item.createdAt;
    return now - new Date(ref).getTime() > STALE_SYNCING_MS;
  }
  if (item.status !== 'PENDING') return false;
  if (force || !item.nextRetryAt) return true;
  return new Date(item.nextRetryAt).getTime() <= now;
}

export function canSyncOfflineItemForContext(
  item: OfflineCashQueueItem,
  ctx: Pick<SessionContext, 'tenantId' | 'stationId' | 'actorEmail'>,
): boolean {
  return (
    item.tenantId === ctx.tenantId &&
    item.stationId === ctx.stationId &&
    item.actorEmail.trim().toLowerCase() === ctx.actorEmail.trim().toLowerCase()
  );
}

function hasIndexedDB(): boolean {
  return typeof window !== 'undefined' && typeof window.indexedDB !== 'undefined';
}

function readFallback(): OfflineCashQueueItem[] {
  try {
    if (typeof localStorage !== 'undefined') {
      const raw = localStorage.getItem(FALLBACK_LS_KEY);
      if (raw) return JSON.parse(raw) as OfflineCashQueueItem[];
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

export async function idbGetAll(): Promise<OfflineCashQueueItem[]> {
  if (!hasIndexedDB()) return readFallback();
  try {
    const db = await openQueueDB();
    return await new Promise<OfflineCashQueueItem[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as OfflineCashQueueItem[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error('Erreur lecture IndexedDB'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    return readFallback();
  }
}

export async function idbPut(item: OfflineCashQueueItem): Promise<void> {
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
      const req = tx.objectStore(STORE_NAME).put(item);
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

export async function idbDelete(idempotencyKey: string): Promise<void> {
  if (!hasIndexedDB()) {
    writeFallback(readFallback().filter((i) => i.idempotencyKey !== idempotencyKey));
    return;
  }
  try {
    const db = await openQueueDB();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const req = tx.objectStore(STORE_NAME).delete(idempotencyKey);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error ?? new Error('Erreur suppression IndexedDB'));
      tx.oncomplete = () => db.close();
    });
  } catch {
    writeFallback(readFallback().filter((i) => i.idempotencyKey !== idempotencyKey));
  }
}
