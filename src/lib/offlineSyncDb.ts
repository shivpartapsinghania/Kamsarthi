import type { WorkDiaryEntry } from '../types/index.ts';

export const OFFLINE_DB_NAME = 'kaamsaathi_offline_db';
export const OFFLINE_DB_VERSION = 1;
export const SYNC_STORE = 'diary_sync_queue';
export const CACHE_STORE = 'cached_diary_state';
export const UPI_QR_STORE = 'cached_upi_qr';
export const SYNC_TAG = 'kaamsaathi-diary-sync';

export type OfflineMutationOp = 'log_diary' | 'edit_diary' | 'record_payment';
export type OfflineQueueStatus = 'pending' | 'syncing' | 'conflict' | 'failed';

export interface OfflineSyncQueueItem {
  clientSyncId: string;
  userId: string;
  operation: OfflineMutationOp;
  endpoint: string;
  method: 'POST' | 'PATCH';
  payload: Record<string, any>;
  authHeader?: string;
  clientTimestamp: string;
  status: OfflineQueueStatus;
  retryCount: number;
  lastError?: string;
  serverEntrySnapshot?: WorkDiaryEntry;
}

export interface CachedDiaryState {
  userId: string;
  entries: WorkDiaryEntry[];
  summary: {
    totalDaysWorked?: number;
    totalEarned: number;
    totalReceived: number;
    totalPending: number;
    employerConfirmedCount?: number;
    workerReportedCount?: number;
  };
  cachedAt: string;
}

export interface CachedUpiQrPayload {
  cacheKey: string; // e.g. userId
  upiId: string;
  payeeName: string;
  amount: string;
  currencyDisplay: string;
  note: string;
  settlementState: 'pending_settlement' | 'qr_scanned_by_payer' | 'acknowledged';
  upiUri: string;
  generatedAt: string;
}

export function openOfflineDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable in this environment'));
      return;
    }
    const req = indexedDB.open(OFFLINE_DB_NAME, OFFLINE_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SYNC_STORE)) {
        const store = db.createObjectStore(SYNC_STORE, { keyPath: 'clientSyncId' });
        store.createIndex('userId', 'userId', { unique: false });
        store.createIndex('status', 'status', { unique: false });
      }
      if (!db.objectStoreNames.contains(CACHE_STORE)) {
        db.createObjectStore(CACHE_STORE, { keyPath: 'userId' });
      }
      if (!db.objectStoreNames.contains(UPI_QR_STORE)) {
        db.createObjectStore(UPI_QR_STORE, { keyPath: 'cacheKey' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open IndexedDB'));
  });
}

function txPromise<T>(tx: IDBTransaction, valueGetter?: () => T): Promise<T> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(valueGetter ? valueGetter() : (undefined as unknown as T));
    tx.onerror = () => reject(tx.error || new Error('IndexedDB transaction failed'));
    tx.onabort = () => reject(tx.error || new Error('IndexedDB transaction aborted'));
  });
}

export async function enqueueDiaryMutation(item: OfflineSyncQueueItem): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(SYNC_STORE, 'readwrite');
  tx.objectStore(SYNC_STORE).put(item);
  await txPromise(tx);
  db.close();
  emitOfflineQueueChanged();
}

export async function listQueuedMutations(userId?: string): Promise<OfflineSyncQueueItem[]> {
  if (typeof indexedDB === 'undefined') return [];
  const db = await openOfflineDb();
  const tx = db.transaction(SYNC_STORE, 'readonly');
  const store = tx.objectStore(SYNC_STORE);
  const items: OfflineSyncQueueItem[] = await new Promise((resolve, reject) => {
    const req = store.getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  db.close();
  const filtered = userId ? items.filter((i) => i.userId === userId) : items;
  return filtered.sort((a, b) => a.clientTimestamp.localeCompare(b.clientTimestamp));
}

export async function updateQueuedMutation(item: OfflineSyncQueueItem): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(SYNC_STORE, 'readwrite');
  tx.objectStore(SYNC_STORE).put(item);
  await txPromise(tx);
  db.close();
  emitOfflineQueueChanged();
}

export async function removeQueuedMutation(clientSyncId: string): Promise<void> {
  const db = await openOfflineDb();
  const tx = db.transaction(SYNC_STORE, 'readwrite');
  tx.objectStore(SYNC_STORE).delete(clientSyncId);
  await txPromise(tx);
  db.close();
  emitOfflineQueueChanged();
}

export async function clearQueueTokens(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const items = await listQueuedMutations();
  if (items.length === 0) return;
  const db = await openOfflineDb();
  const tx = db.transaction(SYNC_STORE, 'readwrite');
  const store = tx.objectStore(SYNC_STORE);
  for (const item of items) {
    store.put({ ...item, authHeader: undefined });
  }
  await txPromise(tx);
  db.close();
}

export async function saveCachedDiaryState(state: CachedDiaryState): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  const tx = db.transaction(CACHE_STORE, 'readwrite');
  tx.objectStore(CACHE_STORE).put(state);
  await txPromise(tx);
  db.close();
}

export async function loadCachedDiaryState(userId: string): Promise<CachedDiaryState | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openOfflineDb();
  const tx = db.transaction(CACHE_STORE, 'readonly');
  const result: CachedDiaryState | undefined = await new Promise((resolve, reject) => {
    const req = tx.objectStore(CACHE_STORE).get(userId);
    req.onsuccess = () => resolve(req.result || undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result || null;
}

export async function saveCachedUpiQr(payload: CachedUpiQrPayload): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDb();
  const tx = db.transaction(UPI_QR_STORE, 'readwrite');
  tx.objectStore(UPI_QR_STORE).put(payload);
  await txPromise(tx);
  db.close();
}

export async function loadCachedUpiQr(cacheKey: string): Promise<CachedUpiQrPayload | null> {
  if (typeof indexedDB === 'undefined') return null;
  const db = await openOfflineDb();
  const tx = db.transaction(UPI_QR_STORE, 'readonly');
  const result: CachedUpiQrPayload | undefined = await new Promise((resolve, reject) => {
    const req = tx.objectStore(UPI_QR_STORE).get(cacheKey);
    req.onsuccess = () => resolve(req.result || undefined);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result || null;
}

export async function registerBackgroundDiarySync(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return false;
  try {
    const reg = await navigator.serviceWorker.ready;
    if ('sync' in reg && (reg as any).sync?.register) {
      await (reg as any).sync.register(SYNC_TAG);
      return true;
    }
  } catch {
    // Fallback gracefully to foreground online listener
  }
  return false;
}

export function emitOfflineQueueChanged(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('ks-offline-queue-changed'));
  }
}

export interface SyncFlushResult {
  syncedCount: number;
  conflictCount: number;
  failedCount: number;
  remainingCount: number;
}

export async function flushDiarySyncQueue(
  userId?: string,
  authHeaderOverride?: string
): Promise<SyncFlushResult> {
  const queue = await listQueuedMutations(userId);
  let syncedCount = 0;
  let conflictCount = 0;
  let failedCount = 0;

  for (const item of queue) {
    if (item.status === 'conflict') {
      conflictCount += 1;
      continue;
    }
    const authHeader = authHeaderOverride || item.authHeader;
    if (!authHeader) {
      failedCount += 1;
      continue;
    }
    try {
      const response = await fetch(item.endpoint, {
        method: item.method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: authHeader,
          'X-Client-Sync-Id': item.clientSyncId,
        },
        body: JSON.stringify({
          ...item.payload,
          clientSyncId: item.clientSyncId,
          clientTimestamp: item.clientTimestamp,
        }),
      });

      if (response.ok) {
        await removeQueuedMutation(item.clientSyncId);
        syncedCount += 1;
      } else if (response.status === 409) {
        const body = await response.json().catch(() => ({}));
        await updateQueuedMutation({
          ...item,
          status: 'conflict',
          lastError: body.error || 'Server has a newer verified record for this entry.',
          serverEntrySnapshot: body.serverEntry || undefined,
          retryCount: item.retryCount + 1,
        });
        conflictCount += 1;
      } else if (response.status >= 400 && response.status < 500 && response.status !== 408 && response.status !== 429) {
        const body = await response.json().catch(() => ({}));
        await updateQueuedMutation({
          ...item,
          status: 'failed',
          lastError: body.error || `Rejected (${response.status})`,
          retryCount: item.retryCount + 1,
        });
        failedCount += 1;
      } else {
        await updateQueuedMutation({
          ...item,
          status: 'pending',
          retryCount: item.retryCount + 1,
          lastError: `Server status ${response.status} — will retry`,
        });
        failedCount += 1;
      }
    } catch (err: any) {
      await updateQueuedMutation({
        ...item,
        status: 'pending',
        retryCount: item.retryCount + 1,
        lastError: err?.message || 'Network unavailable',
      });
      failedCount += 1;
    }
  }

  const remaining = await listQueuedMutations(userId);
  return {
    syncedCount,
    conflictCount,
    failedCount,
    remainingCount: remaining.length,
  };
}
