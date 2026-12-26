import type { AppStats, SessionState, TermProgress } from '../types';

const DB_NAME = 'tipografi-sozlugu-db';
const DB_VERSION = 1;
const STORE_PROGRESS = 'progress';
const STORE_META = 'meta';
const SYNC_CHANNEL_NAME = 'tipografi-sozlugu-sync';

export interface PersistedData {
  progressMap: Record<string, TermProgress>;
  stats: AppStats | null;
  session: SessionState | null;
  storageAvailable: boolean;
}

export interface StatsDelta {
  xpDelta?: number;
  addDaily?: { dateKey: string; termId: string };
  removeDaily?: { dateKey: string; termId: string };
  quizAnsweredDelta?: number;
  quizCorrectDelta?: number;
}

const TAB_ID = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

let syncChannel: BroadcastChannel | null = null;
function getSyncChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!syncChannel) {
    try {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return syncChannel;
}

export function broadcastStorageSync(): void {
  const ch = getSyncChannel();
  if (!ch) return;
  try {
    ch.postMessage({ type: 'sync', tabId: TAB_ID, updatedAt: Date.now() });
  } catch {
    // Kanal kapalıysa sessizce geç
  }
}

export function subscribeStorageSync(onSync: () => void): () => void {
  const ch = getSyncChannel();
  if (!ch) return () => {};
  const handler = (event: MessageEvent) => {
    const data = event.data as { type?: string; tabId?: string } | null;
    if (data?.type === 'sync' && data.tabId !== TAB_ID) {
      onSync();
    }
  };
  ch.addEventListener('message', handler);
  return () => ch.removeEventListener('message', handler);
}

export function broadcastStorageReset(): void {
  const ch = getSyncChannel();
  if (!ch) return;
  try {
    ch.postMessage({ type: 'reset', tabId: TAB_ID, updatedAt: Date.now() });
  } catch {
    // Kanal kapalıysa sessizce geç
  }
}

export function subscribeStorageReset(onReset: () => void): () => void {
  const ch = getSyncChannel();
  if (!ch) return () => {};
  const handler = (event: MessageEvent) => {
    const data = event.data as { type?: string; tabId?: string } | null;
    if (data?.type === 'reset' && data.tabId !== TAB_ID) {
      onReset();
    }
  };
  ch.addEventListener('message', handler);
  return () => ch.removeEventListener('message', handler);
}

export function buildResetProgressRecords(
  items: TermProgress[],
  clearBookmarks: boolean
): TermProgress[] {
  if (clearBookmarks) return [];
  return items
    .filter((item) => item && item.termId && item.saved === true)
    .map((item) => ({
      termId: item.termId,
      saved: true,
      selfStatus: 'none',
      seen: false,
      discoveryXpAwarded: false,
      verifiedCorrectCount: 0,
      verifiedWrongCount: 0,
      isVerifiedMastered: false,
      srsStage: 0,
      updatedAt: 0,
    }));
}

export function createEmptyStats(): AppStats {
  return {
    xp: 0,
    dailyEvaluatedByDate: {},
    quizAnsweredCount: 0,
    quizCorrectCount: 0,
  };
}

function count(value: number): number {
  return Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

export function applyStatsDelta(base: AppStats, delta: StatsDelta): AppStats {
  const nextDaily = { ...base.dailyEvaluatedByDate };
  const answered = Math.max(0, count(base.quizAnsweredCount) + (delta.quizAnsweredDelta ?? 0));
  const correct = Math.max(0, count(base.quizCorrectCount) + (delta.quizCorrectDelta ?? 0));
  if (delta.addDaily) {
    const { dateKey, termId } = delta.addDaily;
    const existing = Array.isArray(nextDaily[dateKey]) ? nextDaily[dateKey] : [];
    if (!existing.includes(termId)) {
      nextDaily[dateKey] = [...existing, termId];
    }
  }
  if (delta.removeDaily) {
    const { dateKey, termId } = delta.removeDaily;
    const existing = Array.isArray(nextDaily[dateKey]) ? nextDaily[dateKey] : [];
    nextDaily[dateKey] = existing.filter((id) => id !== termId);
  }

  return {
    xp: Math.max(0, count(base.xp) + (delta.xpDelta ?? 0)),
    dailyEvaluatedByDate: nextDaily,
    quizAnsweredCount: answered,
    quizCorrectCount: Math.min(correct, answered),
  };
}

export async function requestPersistentStorage(): Promise<boolean> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.persist) return false;
    if (navigator.storage.persisted) {
      const already = await navigator.storage.persisted();
      if (already) return true;
    }
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}

const memoryFallback: Omit<PersistedData, 'storageAvailable'> = {
  progressMap: {},
  stats: null,
  session: null,
};

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openDB(): Promise<IDBDatabase | null> {
  if (!dbPromise) {
    dbPromise = new Promise((resolve) => {
      try {
        // Bazı gizlilik kiplerinde indexedDB özelliğini okumak bile hata verir.
        let blocked = false;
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
        req.onsuccess = () => {
          const db = req.result;
          if (blocked) {
            db.close();
            return;
          }
          db.onclose = () => { dbPromise = null; };
          db.onversionchange = () => {
            db.close();
            dbPromise = null;
          };
          resolve(db);
        };
        req.onerror = () => resolve(null);
        req.onblocked = () => {
          blocked = true;
          resolve(null);
        };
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
      storageAvailable: false,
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
        const stats = statsReq.result ? applyStatsDelta(statsReq.result, {}) : null;
        if (stats) {
          const daily = stats.dailyEvaluatedByDate;
          for (const key of Object.keys(daily)) {
            if (!Array.isArray(daily[key])) delete daily[key];
          }
        }
        resolve({
          progressMap: map,
          stats,
          session: (sessionReq.result as SessionState) ?? null,
          storageAvailable: true,
        });
      };

      tx.onerror = () => {
        resolve({
          progressMap: {},
          stats: null,
          session: null,
          storageAvailable: false,
        });
      };
      tx.onabort = () => {
        resolve({
          progressMap: {},
          stats: null,
          session: null,
          storageAvailable: false,
        });
      };
    } catch {
      resolve({
        progressMap: {},
        stats: null,
        session: null,
        storageAvailable: false,
      });
    }
  });
}

export async function saveProgressItem(item: TermProgress): Promise<boolean> {
  memoryFallback.progressMap[item.termId] = item;
  const db = await openDB();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_PROGRESS, 'readwrite');
      tx.objectStore(STORE_PROGRESS).put(item);
      tx.oncomplete = () => {
        broadcastStorageSync();
        resolve(true);
      };
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function commitProgressAndStatsTransaction(
  item: TermProgress | null,
  delta: StatsDelta,
  options?: { guardDiscoveryXpTermId?: string; session?: SessionState }
): Promise<{ stats: AppStats; ok: boolean }> {
  const fallbackBase = memoryFallback.stats ?? createEmptyStats();
  const fallbackItem = options?.guardDiscoveryXpTermId
    ? memoryFallback.progressMap[options.guardDiscoveryXpTermId]
    : undefined;
  const fallbackDelta: StatsDelta =
    options?.guardDiscoveryXpTermId && fallbackItem?.discoveryXpAwarded
      ? { ...delta, xpDelta: 0 }
      : delta;
  const fallbackNext = applyStatsDelta(fallbackBase, fallbackDelta);

  if (item) {
    memoryFallback.progressMap[item.termId] = item;
  }
  memoryFallback.stats = fallbackNext;
  if (options?.session) memoryFallback.session = options.session;

  const db = await openDB();
  if (!db) {
    return { stats: fallbackNext, ok: false };
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_PROGRESS, STORE_META], 'readwrite');
      const progressStore = tx.objectStore(STORE_PROGRESS);
      const metaStore = tx.objectStore(STORE_META);

      const statsReq = metaStore.get('stats');
      const existingProgressReq = options?.guardDiscoveryXpTermId
        ? progressStore.get(options.guardDiscoveryXpTermId)
        : null;

      let committedStats: AppStats = fallbackNext;
      let resolvedExisting: TermProgress | undefined;
      let gotStats = false;
      let gotProgress = existingProgressReq === null;

      const tryCommit = () => {
        if (!gotStats || !gotProgress) return;
        const currentStats = (statsReq.result as AppStats | undefined) ?? createEmptyStats();
        const effectiveDelta: StatsDelta =
          options?.guardDiscoveryXpTermId && resolvedExisting?.discoveryXpAwarded
            ? { ...delta, xpDelta: 0 }
            : delta;
        committedStats = applyStatsDelta(currentStats, effectiveDelta);
        memoryFallback.stats = committedStats;
        metaStore.put(committedStats, 'stats');
        if (options?.session) metaStore.put(options.session, 'session');
        if (item) {
          progressStore.put(item);
        }
      };

      statsReq.onsuccess = () => {
        gotStats = true;
        tryCommit();
      };

      if (existingProgressReq) {
        existingProgressReq.onsuccess = () => {
          resolvedExisting = existingProgressReq.result as TermProgress | undefined;
          gotProgress = true;
          tryCommit();
        };
      }

      tx.oncomplete = () => {
        broadcastStorageSync();
        resolve({ stats: committedStats, ok: true });
      };
      tx.onerror = () => resolve({ stats: fallbackNext, ok: false });
      tx.onabort = () => resolve({ stats: fallbackNext, ok: false });
    } catch {
      resolve({ stats: fallbackNext, ok: false });
    }
  });
}

export async function saveMetaValue<T>(key: 'stats' | 'session', value: T): Promise<boolean> {
  if (key === 'stats') memoryFallback.stats = value as unknown as AppStats;
  if (key === 'session') memoryFallback.session = value as unknown as SessionState;

  const db = await openDB();
  if (!db) return false;

  return new Promise<boolean>((resolve) => {
    try {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put(value, key);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

export async function resetAllProgressTransaction(options: {
  clearBookmarks: boolean;
  nextSession: SessionState;
}): Promise<boolean> {
  const db = await openDB();
  if (!db) return false;

  const emptyStats = createEmptyStats();

  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      resolve(ok);
    };

    try {
      const tx = db.transaction([STORE_PROGRESS, STORE_META], 'readwrite');
      const progressStore = tx.objectStore(STORE_PROGRESS);
      const metaStore = tx.objectStore(STORE_META);
      let nextProgressMap: Record<string, TermProgress> = {};

      const writeResetMeta = () => {
        metaStore.clear();
        metaStore.put(emptyStats, 'stats');
        metaStore.put(options.nextSession, 'session');
      };

      if (options.clearBookmarks) {
        progressStore.clear();
        writeResetMeta();
      } else {
        const allReq = progressStore.getAll();
        allReq.onsuccess = () => {
          const preserved = buildResetProgressRecords(
            (allReq.result as TermProgress[]) ?? [],
            false
          );
          nextProgressMap = {};
          progressStore.clear();
          for (const kept of preserved) {
            nextProgressMap[kept.termId] = kept;
            progressStore.put(kept);
          }
          writeResetMeta();
        };
        allReq.onerror = () => finish(false);
      }

      tx.oncomplete = () => {
        memoryFallback.progressMap = nextProgressMap;
        memoryFallback.stats = emptyStats;
        memoryFallback.session = options.nextSession;
        broadcastStorageReset();
        finish(true);
      };
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}
