import { describe, expect, it } from 'vitest';
import { addLocalDays, diffLocalDays, getLocalDateKey } from '../utils/date';
import {
  applyCardSrsOutcome,
  applyQuizOutcome,
  createEmptyProgress,
  isCardDue,
  migrateLegacyProgressMap,
  SRS_INTERVALS,
} from '../utils/srs';

describe('SRS ve yerel tarih hesaplaması', () => {
  it('geçersiz tekrar tarihi kartı kalıcı olarak takvim dışına çıkarmaz', () => {
    const raw = {
      ...createEmptyProgress('govde'), selfStatus: 'repeat' as const, nextReviewDate: 'NaN-NaN-NaN',
    };
    const { progressMap } = migrateLegacyProgressMap({ govde: raw }, '2026-12-26');
    expect(isCardDue(progressMap.govde, '2026-12-26')).toBe(true);
  });

  it('eski kayıttaki geçersiz aşamayı onarır ve geçerli bir tekrar tarihi üretir', () => {
    const today = '2026-12-26';
    for (const srsStage of [-1, 1.5]) {
      const raw = { ...createEmptyProgress('govde'), srsStage, nextReviewDate: today };
      const { progressMap, migratedItems } = migrateLegacyProgressMap({ govde: raw }, today);
      const progress = applyQuizOutcome(progressMap.govde, true, today);
      expect(progress.nextReviewDate).toBe('2026-12-27');
      expect(migratedItems).toHaveLength(1);
      expect(migrateLegacyProgressMap(progressMap, today).migratedItems).toHaveLength(0);
    }
  });

  it('yerel tarih anahtarını gün ekleme/çıkarma ile doğru hesaplar', () => {
    const key = getLocalDateKey(new Date(2026, 11, 30, 23, 55));
    expect(key).toBe('2026-12-30');
    expect(addLocalDays(key, 1)).toBe('2026-12-31');
    expect(addLocalDays(key, 3)).toBe('2027-01-02');
    expect(diffLocalDays('2026-12-30', '2027-01-02')).toBe(3);
  });

  it('doğru test yanıtlarında zamanı geldiğinde 1, 3, 7, 14 ve 30 günlük aralıkları uygular', () => {
    let progress = createEmptyProgress('uyumlama');
    let today = '2026-12-23';

    for (let i = 0; i < SRS_INTERVALS.length; i += 1) {
      progress = applyQuizOutcome(progress, true, today);
      expect(progress.srsStage).toBe(i + 1);
      expect(progress.selfStatus).toBe('know');
      expect(progress.isVerifiedMastered).toBe(true);
      expect(progress.nextReviewDate).toBe(addLocalDays(today, SRS_INTERVALS[i]));
      today = progress.nextReviewDate!;
    }

    // 5. aşamadan sonra en fazla 30 günde sabit kalır
    progress = applyQuizOutcome(progress, true, today);
    expect(progress.srsStage).toBe(5);
    expect(progress.nextReviewDate).toBe(addLocalDays(today, 30));
  });

  it('doğru test yanıtı kartı tekrar listesinden çıkarır ve zamanı gelmemişse aşamayı artırmaz', () => {
    const today = '2026-12-23';
    const repeatCard = applyCardSrsOutcome(createEmptyProgress('uyumlama'), 'repeat', today);
    expect(repeatCard.selfStatus).toBe('repeat');
    expect(isCardDue(repeatCard, today)).toBe(true);

    const corrected = applyQuizOutcome(repeatCard, true, today);
    expect(corrected.selfStatus).toBe('know');
    expect(corrected.isVerifiedMastered).toBe(true);
    expect(corrected.srsStage).toBe(1);
    expect(corrected.nextReviewDate).toBe(addLocalDays(today, 1));
    expect(isCardDue(corrected, today)).toBe(false);

    // Aynı gün (zamanı gelmeden) tekrar doğru yanıt aşamayı artırmamalı
    const repeatedSameDay = applyQuizOutcome(corrected, true, today);
    expect(repeatedSameDay.srsStage).toBe(1);
    expect(repeatedSameDay.nextReviewDate).toBe(addLocalDays(today, 1));
  });

  it('yanlış yanıtta aralığı sıfırlar ve kartı tekrar sırasına alır', () => {
    const today = '2026-12-23';
    let progress = applyQuizOutcome(createEmptyProgress('uyumlama'), true, today);
    progress = applyQuizOutcome(progress, true, progress.nextReviewDate!);
    expect(progress.srsStage).toBe(2);

    progress = applyQuizOutcome(progress, false, today);
    expect(progress.srsStage).toBe(0);
    expect(progress.isVerifiedMastered).toBe(false);
    expect(progress.selfStatus).toBe('repeat');
    expect(progress.nextReviewDate).toBe(today);
    expect(isCardDue(progress, today)).toBe(true);
  });

  it('Biliyorum ve Tekrar et kaydırmaları K2 tekrar takvimini doğru günceller', () => {
    const day1 = '2026-12-23';
    let progress = createEmptyProgress('uyumlama');

    // İlk kez Biliyorum -> aşama 1, yarın
    progress = applyCardSrsOutcome(progress, 'know', day1, 1000);
    expect(progress.selfStatus).toBe('know');
    expect(progress.srsStage).toBe(1);
    expect(progress.nextReviewDate).toBe(addLocalDays(day1, 1));
    expect(isCardDue(progress, day1)).toBe(false);

    // Zamanı gelmemiş kartı art arda sağa kaydırmak aşamayı artırmaz
    const unchanged = applyCardSrsOutcome(progress, 'know', day1, 2000);
    expect(unchanged.srsStage).toBe(1);
    expect(unchanged.nextReviewDate).toBe(addLocalDays(day1, 1));

    // Zamanı gelince sağa kaydırmak aşamayı artırır (1 -> 2, +3 gün)
    const day2 = addLocalDays(day1, 1);
    expect(isCardDue(progress, day2)).toBe(true);
    const advanced = applyCardSrsOutcome(progress, 'know', day2, 3000);
    expect(advanced.srsStage).toBe(2);
    expect(advanced.nextReviewDate).toBe(addLocalDays(day2, 3));
    expect(isCardDue(advanced, day2)).toBe(false);

    // Tekrar et aşamayı sıfırlar ve bugüne planlar
    const repeated = applyCardSrsOutcome(advanced, 'repeat', day2, 4000);
    expect(repeated.selfStatus).toBe('repeat');
    expect(repeated.srsStage).toBe(0);
    expect(repeated.nextReviewDate).toBe(day2);
    expect(isCardDue(repeated, day2)).toBe(true);
  });

  it('takvimi olmayan eski kayıtları tek seferlik geçişle bugüne/yarına alır ve eksiksiz okur', () => {
    const today = '2026-12-23';
    const rawMap = {
      a: {
        termId: 'a',
        saved: true,
        selfStatus: 'repeat' as const,
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 2,
        updatedAt: 100,
      },
      b: {
        termId: 'b',
        saved: false,
        selfStatus: 'know' as const,
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 0,
        updatedAt: 101,
      },
      c: {
        termId: 'c',
        saved: false,
        selfStatus: 'none' as const,
        seen: false,
        discoveryXpAwarded: false,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 0,
        updatedAt: 102,
      },
      d: {
        ...createEmptyProgress('d'),
        selfStatus: 'know' as const,
        seen: true,
        srsStage: 3,
        nextReviewDate: '2026-12-30',
        updatedAt: 103,
      },
    };

    const { progressMap, migratedItems } = migrateLegacyProgressMap(rawMap, today, 5000);
    expect(migratedItems.map((m) => m.termId).sort()).toEqual(['a', 'b']);

    expect(progressMap.a.srsStage).toBe(0);
    expect(progressMap.a.nextReviewDate).toBe(today);
    expect(isCardDue(progressMap.a, today)).toBe(true);

    expect(progressMap.b.srsStage).toBe(1);
    expect(progressMap.b.nextReviewDate).toBe(addLocalDays(today, 1));
    expect(isCardDue(progressMap.b, today)).toBe(false);

    expect(progressMap.c.nextReviewDate).toBeUndefined();
    expect(progressMap.d.srsStage).toBe(3);
    expect(progressMap.d.nextReviewDate).toBe('2026-12-30');
  });
});
