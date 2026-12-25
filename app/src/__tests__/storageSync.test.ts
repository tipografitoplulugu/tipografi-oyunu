import { describe, expect, it } from 'vitest';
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
