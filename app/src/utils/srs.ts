import type { TermProgress } from '../types';
import { addLocalDays, getLocalDateKey, parseLocalDateKey } from './date';

export const SRS_INTERVALS = [1, 3, 7, 14, 30] as const;

export function createEmptyProgress(termId: string): TermProgress {
  return {
    termId,
    saved: false,
    selfStatus: 'none',
    seen: false,
    discoveryXpAwarded: false,
    verifiedCorrectCount: 0,
    verifiedWrongCount: 0,
    isVerifiedMastered: false,
    srsStage: 0,
    updatedAt: 0,
  };
}

export function isCardUnseen(progress: TermProgress | undefined): boolean {
  if (!progress) return true;
  return !progress.seen && progress.selfStatus === 'none' && !progress.nextReviewDate;
}

/**
 * Kart değerlendirmesine ("Biliyorum" / "Tekrar et") göre tekrar takvimini günceller (K2).
 * - "Tekrar et": aşama sıfırlanır, tekrar tarihi bugün olur.
 * - "Biliyorum": takvimde yoksa veya zamanı gelmişse aşama bir artar (1, 3, 7, 14, 30 gün).
 *   Zamanı gelmemiş kartın takvimi değişmez.
 */
export function applyCardSrsOutcome(
  progress: TermProgress,
  action: 'know' | 'repeat',
  todayKey: string,
  now: number = Date.now()
): TermProgress {
  if (action === 'repeat') {
    return {
      ...progress,
      seen: true,
      selfStatus: 'repeat',
      discoveryXpAwarded: true,
      srsStage: 0,
      lastReviewedDate: todayKey,
      nextReviewDate: todayKey,
      updatedAt: now,
    };
  }

  const shouldAdvance = !progress.nextReviewDate || isCardDue(progress, todayKey);
  if (!shouldAdvance) {
    return {
      ...progress,
      seen: true,
      selfStatus: 'know',
      discoveryXpAwarded: true,
      updatedAt: now,
    };
  }

  const nextStage = Math.min((progress.srsStage || 0) + 1, SRS_INTERVALS.length);
  const intervalDays = SRS_INTERVALS[nextStage - 1];
  return {
    ...progress,
    seen: true,
    selfStatus: 'know',
    discoveryXpAwarded: true,
    srsStage: nextStage,
    lastReviewedDate: todayKey,
    nextReviewDate: addLocalDays(todayKey, intervalDays),
    updatedAt: now,
  };
}

/**
 * Quiz yanıtına göre tekrar aralığını ve doğrulanmış bilgi durumunu günceller.
 * Doğru: kartı tekrar listesinden çıkarır; takvimde yoksa veya zamanı gelmişse 1 -> 3 -> 7 -> 14 -> 30 gün artırır.
 * Yanlış: aralığı başa (0) alır ve kartı hemen tekrar sırasına ekler.
 */
export function applyQuizOutcome(
  progress: TermProgress,
  isCorrect: boolean,
  todayKey: string,
  now: number = Date.now()
): TermProgress {
  if (isCorrect) {
    const shouldAdvance = !progress.nextReviewDate || isCardDue(progress, todayKey);
    if (!shouldAdvance) {
      return {
        ...progress,
        seen: true,
        selfStatus: 'know',
        isVerifiedMastered: true,
        verifiedCorrectCount: progress.verifiedCorrectCount + 1,
        updatedAt: now,
      };
    }

    const nextStage = Math.min((progress.srsStage || 0) + 1, SRS_INTERVALS.length);
    const intervalDays = SRS_INTERVALS[nextStage - 1];
    return {
      ...progress,
      seen: true,
      selfStatus: 'know',
      srsStage: nextStage,
      isVerifiedMastered: true,
      verifiedCorrectCount: progress.verifiedCorrectCount + 1,
      lastReviewedDate: todayKey,
      nextReviewDate: addLocalDays(todayKey, intervalDays),
      updatedAt: now,
    };
  }

  return {
    ...progress,
    seen: true,
    selfStatus: 'repeat',
    srsStage: 0,
    isVerifiedMastered: false,
    verifiedWrongCount: progress.verifiedWrongCount + 1,
    lastReviewedDate: todayKey,
    nextReviewDate: todayKey,
    updatedAt: now,
  };
}

export function isCardDue(progress: TermProgress | undefined, todayKey: string): boolean {
  if (!progress || !progress.nextReviewDate) return false;
  return progress.nextReviewDate <= todayKey;
}

/**
 * Takvimi olmayan eski ilerleme kayıtlarını tek seferlik geçişle takvime alır:
 * - "repeat" -> aşama 0, tekrar tarihi bugün
 * - "know" -> en az aşama 1, tekrar tarihi yarın
 */
export function migrateLegacyProgress(
  raw: Partial<TermProgress> & { termId: string },
  todayKey: string,
  now: number = Date.now()
): { progress: TermProgress; migrated: boolean } {
  const stage = raw.srsStage ?? 0;
  const srsStage = Number.isInteger(stage) && stage >= 0 ? Math.min(stage, SRS_INTERVALS.length) : 0;
  const validDate = typeof raw.nextReviewDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(raw.nextReviewDate) &&
    getLocalDateKey(parseLocalDateKey(raw.nextReviewDate)) === raw.nextReviewDate;
  const normalized: TermProgress = {
    ...createEmptyProgress(raw.termId),
    ...raw,
    srsStage,
    nextReviewDate: validDate ? raw.nextReviewDate : undefined,
    verifiedCorrectCount:
      typeof raw.verifiedCorrectCount === 'number' ? raw.verifiedCorrectCount : 0,
    verifiedWrongCount: typeof raw.verifiedWrongCount === 'number' ? raw.verifiedWrongCount : 0,
    updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : 0,
  };

  if (!normalized.nextReviewDate && normalized.selfStatus === 'repeat') {
    return {
      progress: {
        ...normalized,
        srsStage: 0,
        lastReviewedDate: normalized.lastReviewedDate ?? todayKey,
        nextReviewDate: todayKey,
        updatedAt: now,
      },
      migrated: true,
    };
  }

  if (!normalized.nextReviewDate && normalized.selfStatus === 'know') {
    return {
      progress: {
        ...normalized,
        srsStage: Math.max(normalized.srsStage || 0, 1),
        lastReviewedDate: normalized.lastReviewedDate ?? todayKey,
        nextReviewDate: addLocalDays(todayKey, 1),
        updatedAt: now,
      },
      migrated: true,
    };
  }

  return {
    progress: normalized,
    migrated: stage !== srsStage || raw.nextReviewDate !== normalized.nextReviewDate,
  };
}

export function migrateLegacyProgressMap(
  rawMap: Record<string, TermProgress>,
  todayKey: string,
  now: number = Date.now()
): { progressMap: Record<string, TermProgress>; migratedItems: TermProgress[] } {
  const progressMap: Record<string, TermProgress> = {};
  const migratedItems: TermProgress[] = [];

  for (const [termId, item] of Object.entries(rawMap)) {
    if (!item) continue;
    const { progress, migrated } = migrateLegacyProgress(
      { ...item, termId: item.termId || termId },
      todayKey,
      now
    );
    progressMap[progress.termId] = progress;
    if (migrated) {
      migratedItems.push(progress);
    }
  }

  return { progressMap, migratedItems };
}
