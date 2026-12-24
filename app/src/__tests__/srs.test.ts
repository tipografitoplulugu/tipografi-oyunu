import { describe, expect, it } from 'vitest';
import { addLocalDays, diffLocalDays, getLocalDateKey } from '../utils/date';
import { applyQuizOutcome, createEmptyProgress, isCardDue, SRS_INTERVALS } from '../utils/srs';

describe('SRS ve yerel tarih hesaplaması', () => {
  it('yerel tarih anahtarını gün ekleme/çıkarma ile doğru hesaplar', () => {
    const key = getLocalDateKey(new Date(2026, 11, 30, 23, 55));
    expect(key).toBe('2026-12-30');
    expect(addLocalDays(key, 1)).toBe('2026-12-31');
    expect(addLocalDays(key, 3)).toBe('2027-01-02');
    expect(diffLocalDays('2026-12-30', '2027-01-02')).toBe(3);
  });

  it('doğru yanıtlarda 1, 3, 7, 14 ve 30 günlük aralıkları uygular', () => {
    let progress = createEmptyProgress('uyumlama');
    let today = '2026-12-23';

    for (let i = 0; i < SRS_INTERVALS.length; i += 1) {
      progress = applyQuizOutcome(progress, true, today);
      expect(progress.srsStage).toBe(i + 1);
      expect(progress.isVerifiedMastered).toBe(true);
      expect(progress.nextReviewDate).toBe(addLocalDays(today, SRS_INTERVALS[i]));
    }

    // 5. aşamadan sonra en fazla 30 günde sabit kalır
    progress = applyQuizOutcome(progress, true, today);
    expect(progress.srsStage).toBe(5);
    expect(progress.nextReviewDate).toBe(addLocalDays(today, 30));
  });

  it('yanlış yanıtta aralığı sıfırlar ve kartı tekrar sırasına alır', () => {
    const today = '2026-12-23';
    let progress = applyQuizOutcome(createEmptyProgress('uyumlama'), true, today);
    progress = applyQuizOutcome(progress, true, today);
    expect(progress.srsStage).toBe(2);

    progress = applyQuizOutcome(progress, false, today);
    expect(progress.srsStage).toBe(0);
    expect(progress.isVerifiedMastered).toBe(false);
    expect(progress.selfStatus).toBe('repeat');
    expect(progress.nextReviewDate).toBe(today);
    expect(isCardDue(progress, today)).toBe(true);
  });
});
