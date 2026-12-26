import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyStatsDelta } from '../storage/db';
import type { AppStats } from '../types';

describe('Çoklu sekme atomik istatistik deltasını birleştirme (Faz 5 #20)', () => {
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
