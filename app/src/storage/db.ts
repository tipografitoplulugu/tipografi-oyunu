import type { AppStats, SessionState, TermProgress } from '../types';

const DB_NAME = 'tipografi-sozlugu-db';
const DB_VERSION = 1;
const STORE_PROGRESS = 'progress';
const STORE_META = 'meta';

export interface PersistedData {
  progressMap: Record<string, TermProgress>;
  stats: AppStats | null;
  session: SessionState | null;
}

const memoryFallback: PersistedData = {
  progressMap: {},
  stats: null,
  session: null,
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDB(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') {
    return Promise.resolve(null);
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        const req = indexedDB.open(DB_NAME, DB_VERSION);
        req.onupgradeneeded = () => {
          const db = req.result;
          if (!db.objectStoreNames.contains(STORE_PROGRESS)) {
            db.createObjectStore(STORE_PROGRESS, { keyPath: 'termId' });
          }
          if (!db.objectStoreNames.contains(STORE_META)) {
            db.createObjectStore(STORE_META);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });
  }
  return dbPromise;
}

export async function loadPersistedData(): Promise<PersistedData> {
  const db = await openDB();
  if (!db) {
    return {
      progressMap: { ...memoryFallback.progressMap },
      stats: memoryFallback.stats,
      session: memoryFallback.session,
    };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_PROGRESS, STORE_META], 'readonly');
      const progressStore = tx.objectStore(STORE_PROGRESS);
      const metaStore = tx.objectStore(STORE_META);

      const allReq = progressStore.getAll();
      const statsReq = metaStore.get('stats');
      const sessionReq = metaStore.get('session');

      tx.oncomplete = () => {
        const map: Record<string, TermProgress> = {};
        for (const item of (allReq.result as TermProgress[]) ?? []) {
          if (item && item.termId) {
            map[item.termId] = item;
          }
        }
        resolve({
          progressMap: map,
          stats: (statsReq.result as AppStats) ?? null,
          session: (sessionReq.result as SessionState) ?? null,
        });
      };

      tx.onerror = () => {
        resolve({ progressMap: {}, stats: null, session: null });
      };
    } catch {
      resolve({ progressMap: {}, stats: null, session: null });
    }
  });
}

export async function saveProgressItem(item: TermProgress): Promise<void> {
  memoryFallback.progressMap[item.termId] = item;
  const db = await openDB();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_PROGRESS, 'readwrite');
      tx.objectStore(STORE_PROGRESS).put(item);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function saveMetaValue<T>(key: 'stats' | 'session', value: T): Promise<void> {
  if (key === 'stats') memoryFallback.stats = value as unknown as AppStats;
  if (key === 'session') memoryFallback.session = value as unknown as SessionState;

  const db = await openDB();
  if (!db) return;

  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put(value, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
