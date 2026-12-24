import type { TermProgress } from '../types';
import { addLocalDays } from './date';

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

/**
 * Quiz yanıtına göre tekrar aralığını ve doğrulanmış bilgi durumunu günceller.
 * Doğru: 1 -> 3 -> 7 -> 14 -> 30 gün.
 * Yanlış: aralığı başa (0) alır ve kartı hemen tekrar sırasına ekler.
 */
export function applyQuizOutcome(
  progress: TermProgress,
  isCorrect: boolean,
  todayKey: string,
  now: number = Date.now()
): TermProgress {
  if (isCorrect) {
    const nextStage = Math.min(progress.srsStage + 1, SRS_INTERVALS.length);
    const intervalDays = SRS_INTERVALS[nextStage - 1];
    return {
      ...progress,
      seen: true,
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
