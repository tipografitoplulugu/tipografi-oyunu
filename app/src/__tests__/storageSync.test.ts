import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyStatsDelta } from '../storage/db';
import type { AppStats, SessionState } from '../types';
import { createEmptyProgress } from '../utils/srs';

describe('Çoklu sekme atomik istatistik deltasını birleştirme (Faz 5 #20)', () => {
  it('eski kayıtta eksik sayaçlar NaN üretmez, bozuk günlük liste işlem hatasına yol açmaz', () => {
    const old = { xp: 20, dailyEvaluatedByDate: { bugün: 1 } } as unknown as AppStats;
    expect(applyStatsDelta(old, {
      addDaily: { dateKey: 'bugün', termId: 'govde' },
      quizAnsweredDelta: 1,
    })).toEqual({
      xp: 20, dailyEvaluatedByDate: { bugün: ['govde'] },
      quizAnsweredCount: 1, quizCorrectCount: 0,
    });
  });

  it('iki sekme farklı kartları değerlendirince XP ve günlük sayaç toplanır', () => {
    const today = '2026-12-25';
    const initial: AppStats = {
      xp: 0,
      dailyEvaluatedByDate: {},
      quizAnsweredCount: 0,
      quizCorrectCount: 0,
    };

    const afterTab1 = applyStatsDelta(initial, {
      xpDelta: 10,
      addDaily: { dateKey: today, termId: 'uyumlama' },
    });
    expect(afterTab1.xp).toBe(10);
    expect(afterTab1.dailyEvaluatedByDate[today]).toEqual(['uyumlama']);

    const afterTab2 = applyStatsDelta(afterTab1, {
      xpDelta: 10,
      addDaily: { dateKey: today, termId: 'harf-dosemesi' },
    });
    expect(afterTab2.xp).toBe(20);
    expect(afterTab2.dailyEvaluatedByDate[today]).toEqual(['uyumlama', 'harf-dosemesi']);
  });

  it('aynı kart günlük listeye iki kez eklenmez ve geri alma yalnızca kendi artışını siler', () => {
    const today = '2026-12-25';
    const base: AppStats = {
      xp: 20,
      dailyEvaluatedByDate: { [today]: ['uyumlama', 'harf-dosemesi'] },
      quizAnsweredCount: 2,
      quizCorrectCount: 1,
    };

    const dup = applyStatsDelta(base, {
      xpDelta: 0,
      addDaily: { dateKey: today, termId: 'uyumlama' },
    });
    expect(dup.xp).toBe(20);
    expect(dup.dailyEvaluatedByDate[today]).toEqual(['uyumlama', 'harf-dosemesi']);

    const undone = applyStatsDelta(base, {
      xpDelta: -10,
      removeDaily: { dateKey: today, termId: 'harf-dosemesi' },
    });
    expect(undone.xp).toBe(10);
    expect(undone.dailyEvaluatedByDate[today]).toEqual(['uyumlama']);
    expect(undone.quizAnsweredCount).toBe(2);
    expect(undone.quizCorrectCount).toBe(1);
  });

  it('quiz yanıt deltalarını mevcut değerlerin üzerine atomik ekler ve XP sıfırın altına düşmez', () => {
    const base: AppStats = {
      xp: 5,
      dailyEvaluatedByDate: {},
      quizAnsweredCount: 3,
      quizCorrectCount: 2,
    };

    const updated = applyStatsDelta(base, {
      xpDelta: -20,
      quizAnsweredDelta: 1,
      quizCorrectDelta: 1,
    });
    expect(updated.xp).toBe(0);
    expect(updated.quizAnsweredCount).toBe(4);
    expect(updated.quizCorrectCount).toBe(3);
  });
});

describe('#9 IndexedDB abort hata yönetimi', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('depolama erişiminde SecurityError atan tarayıcıda bellek kipine düşer', async () => {
    vi.stubGlobal('indexedDB', undefined);
    const denied = () => { throw new DOMException('Erişim engellendi', 'SecurityError'); };
    Object.defineProperty(globalThis, 'indexedDB', { configurable: true, get: denied });
    vi.stubGlobal('navigator', { get storage() { return denied(); } });
    const db = await import('../storage/db');
    expect((await db.loadPersistedData()).storageAvailable).toBe(false);
    expect(await db.saveProgressItem(createEmptyProgress('govde'))).toBe(false);
    expect(await db.requestPersistentStorage()).toBe(false);
  });

  it('beklenmedik bağlantı kapanmasından sonra yazmak için veritabanını yeniden açar', async () => {
    const fakeDb = {
      onclose: null as null | (() => void),
      transaction: () => {
        const tx = { oncomplete: null as null | (() => void), objectStore: () => ({ put() {} }) };
        queueMicrotask(() => tx.oncomplete?.());
        return tx;
      },
    };
    const open = vi.fn(() => {
      const req = { result: fakeDb, onsuccess: null as null | (() => void) };
      queueMicrotask(() => req.onsuccess?.());
      return req;
    });
    vi.stubGlobal('indexedDB', { open });
    const db = await import('../storage/db');
    await db.saveMetaValue('stats', db.createEmptyStats());
    fakeDb.onclose?.();
    await db.saveMetaValue('stats', db.createEmptyStats());
    expect(open).toHaveBeenCalledTimes(2);
  });

  it('saveProgressItem ve saveMetaValue tx.onabort olduğunda asılı kalmadan false döner', async () => {
    vi.resetModules();
    const fakeTx = {
      objectStore: () => ({
        put: () => {
          queueMicrotask(() => {
            fakeTx.onabort?.();
          });
        },
      }),
      oncomplete: null as null | (() => void),
      onerror: null as null | (() => void),
      onabort: null as null | (() => void),
    };
    const fakeDb = {
      objectStoreNames: { contains: () => true },
      transaction: () => fakeTx,
    };
    vi.stubGlobal('indexedDB', {
      open: () => {
        const req: {
          result: typeof fakeDb;
          onsuccess: null | (() => void);
          onerror: null | (() => void);
          onblocked: null | (() => void);
          onupgradeneeded: null | (() => void);
        } = {
          result: fakeDb,
          onsuccess: null,
          onerror: null,
          onblocked: null,
          onupgradeneeded: null,
        };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    });

    const dbMod = await import('../storage/db');
    const progOk = await dbMod.saveProgressItem({
      termId: 'uyumlama',
      saved: true,
      selfStatus: 'none',
      seen: false,
      discoveryXpAwarded: false,
      verifiedCorrectCount: 0,
      verifiedWrongCount: 0,
      isVerifiedMastered: false,
      srsStage: 0,
      updatedAt: 1,
    });
    const metaOk = await dbMod.saveMetaValue('session', {
      currentDeckIds: [],
      deckIndex: 0,
      customDeckFilter: null,
      mode: 'explore',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: '2026-12-26',
      sessionInitialized: true,
    });

    expect(progOk).toBe(false);
    expect(metaOk).toBe(false);
  });
});

describe('İlerlemeyi sıfırlama yardımcıları ve tek işlem / reset yayını', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  function createFakeBroadcastChannelClass(bus: Array<(event: { data: unknown }) => void>) {
    return class FakeBroadcastChannel {
      name: string;
      private listeners = new Set<(event: { data: unknown }) => void>();
      constructor(name: string) {
        this.name = name;
        bus.push((event) => {
          for (const listener of this.listeners) listener(event);
        });
      }
      addEventListener(type: string, cb: (event: { data: unknown }) => void) {
        if (type === 'message') this.listeners.add(cb);
      }
      removeEventListener(type: string, cb: (event: { data: unknown }) => void) {
        if (type === 'message') this.listeners.delete(cb);
      }
      postMessage(data: unknown) {
        for (const dispatch of bus) {
          dispatch({ data });
        }
      }
      close() {
        this.listeners.clear();
      }
    };
  }

  function createFakeIndexedDb(initialProgress: Array<Record<string, unknown>>, mode: 'ok' | 'abort' | 'error' = 'ok') {
    const storeProgress = new Map<string, Record<string, unknown>>();
    for (const item of initialProgress) {
      storeProgress.set(String(item.termId), { ...item });
    }
    const storeMeta = new Map<string, unknown>([
      ['stats', { xp: 50, dailyEvaluatedByDate: { '2026-12-26': ['uyumlama'] }, quizAnsweredCount: 2, quizCorrectCount: 1 }],
      ['session', { currentDeckIds: ['uyumlama'], deckIndex: 0 }],
    ]);
    const txCalls: Array<{ stores: string[]; mode: string }> = [];

    const makeReq = <T,>(run: () => T) => {
      const req = {
        result: undefined as unknown as T,
        onsuccess: null as null | (() => void),
        onerror: null as null | (() => void),
      };
      queueMicrotask(() => {
        req.result = run();
        req.onsuccess?.();
      });
      return req;
    };

    const fakeDb = {
      objectStoreNames: { contains: () => true },
      transaction: (stores: string | string[], txMode: string) => {
        const storeList = Array.isArray(stores) ? stores : [stores];
        txCalls.push({ stores: storeList, mode: txMode });

        let ended = false;
        const finish = () => {
          if (ended) return;
          ended = true;
          if (mode === 'abort') fakeTx.onabort?.();
          else if (mode === 'error') fakeTx.onerror?.();
          else fakeTx.oncomplete?.();
        };

        const fakeTx = {
          oncomplete: null as null | (() => void),
          onerror: null as null | (() => void),
          onabort: null as null | (() => void),
          objectStore: (name: string) => {
            if (name === 'progress') {
              return {
                getAll: () => makeReq(() => Array.from(storeProgress.values()).map((v) => ({ ...v }))),
                clear: () => {
                  storeProgress.clear();
                },
                put: (val: Record<string, unknown>) => {
                  storeProgress.set(String(val.termId), { ...val });
                },
              };
            }
            return {
              get: (key: string) => makeReq(() => storeMeta.get(key)),
              clear: () => {
                storeMeta.clear();
              },
              put: (val: unknown, key: string) => {
                storeMeta.set(key, val);
                queueMicrotask(finish);
              },
            };
          },
        };

        if (mode !== 'ok') {
          queueMicrotask(finish);
        }

        return fakeTx;
      },
    };

    return { fakeDb, storeProgress, storeMeta, txCalls };
  }

  it('yanıt, test sayacı ve oturum konumunu aynı IndexedDB işleminde yazar', async () => {
    vi.stubGlobal('BroadcastChannel', createFakeBroadcastChannelClass([]));
    const { fakeDb, storeMeta, storeProgress, txCalls } = createFakeIndexedDb([]);
    vi.stubGlobal('indexedDB', {
      open() {
        const req = { result: fakeDb, onsuccess: null as null | (() => void) };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    });
    const db = await import('../storage/db');
    const item = { ...createEmptyProgress('govde'), verifiedCorrectCount: 1 };
    const session: SessionState = {
      currentDeckIds: ['uyumlama', 'govde'], deckIndex: 1, customDeckFilter: null,
      mode: 'study', sessionInitialized: true, lastSessionDate: '2026-12-26',
      roundEvaluatedIds: [], usedQuestionIds: [], activeQuiz: null,
    };
    const result = await db.commitProgressAndStatsTransaction(
      item, { quizAnsweredDelta: 1, quizCorrectDelta: 1 }, { session }
    );
    expect(result.ok).toBe(true);
    expect(storeProgress.get('govde')).toEqual(item);
    expect(storeMeta.get('stats')).toMatchObject({ quizAnsweredCount: 3, quizCorrectCount: 2 });
    expect(storeMeta.get('session')).toEqual(session);
    expect(txCalls).toEqual([{ stores: ['progress', 'meta'], mode: 'readwrite' }]);
  });

  it('buildResetProgressRecords clearBookmarks=false iken yalnızca yer imini temizleyerek korur, true iken boş dizi döner', async () => {
    const dbMod = await import('../storage/db');
    const items = [
      {
        termId: 'uyumlama',
        saved: true,
        selfStatus: 'know' as const,
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 3,
        verifiedWrongCount: 1,
        isVerifiedMastered: true,
        srsStage: 4,
        lastReviewedDate: '2026-12-25',
        nextReviewDate: '2027-01-08',
        updatedAt: 123456,
      },
      {
        termId: 'harf-dosemesi',
        saved: false,
        selfStatus: 'repeat' as const,
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 2,
        isVerifiedMastered: false,
        srsStage: 0,
        lastReviewedDate: '2026-12-26',
        nextReviewDate: '2026-12-26',
        updatedAt: 789,
      },
    ];

    const kept = dbMod.buildResetProgressRecords(items, false);
    expect(kept).toEqual([
      {
        termId: 'uyumlama',
        saved: true,
        selfStatus: 'none',
        seen: false,
        discoveryXpAwarded: false,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 0,
        updatedAt: 0,
      },
    ]);
    expect(kept[0].lastReviewedDate).toBeUndefined();
    expect(kept[0].nextReviewDate).toBeUndefined();

    expect(dbMod.buildResetProgressRecords(items, true)).toEqual([]);
  });

  it('resetAllProgressTransaction clearBookmarks=false iken tek işlemde yer imlerini korur ve yalnızca reset mesajı yayınlar', async () => {
    vi.resetModules();
    const bus: Array<(event: { data: unknown }) => void> = [];
    const posted: Array<{ type?: string }> = [];
    const FakeBC = createFakeBroadcastChannelClass(bus);
    vi.stubGlobal('BroadcastChannel', FakeBC);
    const observer = new FakeBC('tipografi-sozlugu-sync');
    observer.addEventListener('message', (e) => {
      posted.push(e.data as { type?: string });
    });

    const { fakeDb, storeProgress, storeMeta, txCalls } = createFakeIndexedDb([
      {
        termId: 'uyumlama',
        saved: true,
        selfStatus: 'know',
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 1,
        verifiedWrongCount: 0,
        isVerifiedMastered: true,
        srsStage: 2,
        lastReviewedDate: '2026-12-26',
        nextReviewDate: '2026-12-29',
        updatedAt: 99,
      },
      {
        termId: 'harf-dosemesi',
        saved: false,
        selfStatus: 'repeat',
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 1,
        isVerifiedMastered: false,
        srsStage: 0,
        lastReviewedDate: '2026-12-26',
        nextReviewDate: '2026-12-26',
        updatedAt: 100,
      },
    ]);

    vi.stubGlobal('indexedDB', {
      open: () => {
        const req = {
          result: fakeDb,
          onsuccess: null as null | (() => void),
          onerror: null as null | (() => void),
          onblocked: null as null | (() => void),
          onupgradeneeded: null as null | (() => void),
        };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    });

    const dbMod = await import('../storage/db');
    const nextSession = {
      currentDeckIds: ['uyumlama', 'harf-dosemesi'],
      deckIndex: 0,
      currentTermId: 'uyumlama',
      deckCompletedMessage: null,
      customDeckFilter: null,
      mode: 'explore' as const,
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: '2026-12-26',
      deckOrderDate: '2026-12-26',
      sessionInitialized: true,
      swipeHintSeen: true,
    };

    const ok = await dbMod.resetAllProgressTransaction({ clearBookmarks: false, nextSession });
    expect(ok).toBe(true);
    expect(txCalls).toEqual([{ stores: ['progress', 'meta'], mode: 'readwrite' }]);
    expect(Array.from(storeProgress.keys())).toEqual(['uyumlama']);
    expect(storeProgress.get('uyumlama')).toEqual({
      termId: 'uyumlama',
      saved: true,
      selfStatus: 'none',
      seen: false,
      discoveryXpAwarded: false,
      verifiedCorrectCount: 0,
      verifiedWrongCount: 0,
      isVerifiedMastered: false,
      srsStage: 0,
      updatedAt: 0,
    });
    expect(storeMeta.get('stats')).toEqual({
      xp: 0,
      dailyEvaluatedByDate: {},
      quizAnsweredCount: 0,
      quizCorrectCount: 0,
    });
    expect(storeMeta.get('session')).toEqual(nextSession);
    expect(posted.map((m) => m.type)).toEqual(['reset']);
  });

  it('resetAllProgressTransaction clearBookmarks=true iken progress mağazasını tamamen boşaltır', async () => {
    vi.resetModules();
    const bus: Array<(event: { data: unknown }) => void> = [];
    vi.stubGlobal('BroadcastChannel', createFakeBroadcastChannelClass(bus));
    const { fakeDb, storeProgress, txCalls } = createFakeIndexedDb([
      {
        termId: 'uyumlama',
        saved: true,
        selfStatus: 'know',
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 1,
        verifiedWrongCount: 0,
        isVerifiedMastered: true,
        srsStage: 1,
        updatedAt: 99,
      },
    ]);

    vi.stubGlobal('indexedDB', {
      open: () => {
        const req = {
          result: fakeDb,
          onsuccess: null as null | (() => void),
          onerror: null as null | (() => void),
          onblocked: null as null | (() => void),
          onupgradeneeded: null as null | (() => void),
        };
        queueMicrotask(() => req.onsuccess?.());
        return req;
      },
    });

    const dbMod = await import('../storage/db');
    const ok = await dbMod.resetAllProgressTransaction({
      clearBookmarks: true,
      nextSession: {
        currentDeckIds: ['uyumlama'],
        deckIndex: 0,
        currentTermId: 'uyumlama',
        deckCompletedMessage: null,
        customDeckFilter: null,
        mode: 'explore',
        roundEvaluatedIds: [],
        usedQuestionIds: [],
        activeQuiz: null,
        lastSessionDate: '2026-12-26',
        deckOrderDate: '2026-12-26',
        sessionInitialized: true,
        swipeHintSeen: true,
      },
    });

    expect(ok).toBe(true);
    expect(txCalls).toEqual([{ stores: ['progress', 'meta'], mode: 'readwrite' }]);
    expect(storeProgress.size).toBe(0);
  });

  it('resetAllProgressTransaction abort/error/IDB yok durumlarında false döner ve reset yayını yapmaz', async () => {
    for (const mode of ['abort', 'error', 'missing'] as const) {
      vi.resetModules();
      const bus: Array<(event: { data: unknown }) => void> = [];
      const posted: unknown[] = [];
      const FakeBC = createFakeBroadcastChannelClass(bus);
      vi.stubGlobal('BroadcastChannel', FakeBC);
      const observer = new FakeBC('tipografi-sozlugu-sync');
      observer.addEventListener('message', (e) => posted.push(e.data));

      if (mode === 'missing') {
        vi.stubGlobal('indexedDB', undefined);
      } else {
        const { fakeDb } = createFakeIndexedDb([], mode);
        vi.stubGlobal('indexedDB', {
          open: () => {
            const req = {
              result: fakeDb,
              onsuccess: null as null | (() => void),
              onerror: null as null | (() => void),
              onblocked: null as null | (() => void),
              onupgradeneeded: null as null | (() => void),
            };
            queueMicrotask(() => req.onsuccess?.());
            return req;
          },
        });
      }

      const dbMod = await import('../storage/db');
      const ok = await dbMod.resetAllProgressTransaction({
        clearBookmarks: false,
        nextSession: {
          currentDeckIds: ['uyumlama'],
          deckIndex: 0,
          customDeckFilter: null,
          mode: 'explore',
          roundEvaluatedIds: [],
          usedQuestionIds: [],
          activeQuiz: null,
          lastSessionDate: '2026-12-26',
          sessionInitialized: true,
          swipeHintSeen: true,
        },
      });
      expect(ok, `mode=${mode}`).toBe(false);
      expect(posted, `mode=${mode} yayın yapmamalı`).toEqual([]);
    }
  });

  it('reset mesajı yalnızca subscribeStorageReset dinleyicisini tetikler, subscribeStorageSync tetiklenmez', async () => {
    vi.resetModules();
    const bus: Array<(event: { data: unknown }) => void> = [];
    const FakeBC = createFakeBroadcastChannelClass(bus);
    vi.stubGlobal('BroadcastChannel', FakeBC);

    const dbMod = await import('../storage/db');
    const onSync = vi.fn();
    const onReset = vi.fn();
    const unsubSync = dbMod.subscribeStorageSync(onSync);
    const unsubReset = dbMod.subscribeStorageReset(onReset);

    const otherTab = new FakeBC('tipografi-sozlugu-sync');
    otherTab.postMessage({ type: 'reset', tabId: 'other-tab', updatedAt: Date.now() });

    expect(onReset).toHaveBeenCalledTimes(1);
    expect(onSync).toHaveBeenCalledTimes(0);

    otherTab.postMessage({ type: 'sync', tabId: 'other-tab', updatedAt: Date.now() });
    expect(onSync).toHaveBeenCalledTimes(1);
    expect(onReset).toHaveBeenCalledTimes(1);

    unsubSync();
    unsubReset();
  });
});
