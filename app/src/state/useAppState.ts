import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  commitProgressAndStatsTransaction,
  loadPersistedData,
  requestPersistentStorage,
  resetAllProgressTransaction,
  saveMetaValue,
  saveProgressItem,
  subscribeStorageReset,
  subscribeStorageSync,
  type StatsDelta,
} from '../storage/db';
import type {
  AppStats,
  CustomDeckFilter,
  DeckMode,
  MainDeckBookmark,
  SessionState,
  Term,
  TermProgress,
  UndoSnapshot,
  ValidatedContent,
  ViewId,
} from '../types';
import { getLocalDateKey } from '../utils/date';
import { buildMiniQuiz, isResumableQuiz } from '../utils/quizEngine';
import {
  applyCardSrsOutcome,
  applyQuizOutcome,
  createEmptyProgress,
  isCardDue,
  isCardUnseen,
  migrateLegacyProgressMap,
} from '../utils/srs';

export const DAILY_GOAL = 5;
export const ROUND_SIZE = 5;
export const DISCOVERY_XP = 10;

export interface CoreAppState {
  progressMap: Record<string, TermProgress>;
  stats: AppStats;
  session: SessionState;
  undoSnapshot: UndoSnapshot | null;
}

export function createInitialStats(): AppStats {
  return {
    xp: 0,
    dailyEvaluatedByDate: {},
    quizAnsweredCount: 0,
    quizCorrectCount: 0,
  };
}

function getEffectiveDeckOrderDate(session: SessionState): string {
  return session.deckOrderDate ?? session.lastSessionDate;
}

export function createInitialSession(terms: Term[], today: string): SessionState {
  const deckIds = terms.map((t) => t.id);
  return {
    currentDeckIds: deckIds,
    deckIndex: 0,
    currentTermId: deckIds[0] ?? null,
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'explore',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: null,
    lastSessionDate: today,
    deckOrderDate: today,
    sessionInitialized: true,
    swipeHintSeen: false,
  };
}

/**
 * Yeni oturumda zamanı gelen tekrarlar ile görülmemiş terimleri 2 tekrara 1 yeni
 * oranında karıştırır (K1); zamanı gelmemiş kartları sona bırakır.
 * İlk kez açılışta varsayılan vitrin sırası korunur.
 */
export function orderDeckWithDueFirst(
  terms: Term[],
  progressMap: Record<string, TermProgress>,
  today: string
): string[] {
  const hasAnyHistory = Object.values(progressMap).some(
    (p) => p.seen || p.selfStatus !== 'none' || p.nextReviewDate
  );
  if (!hasAnyHistory) {
    return terms.map((t) => t.id);
  }

  const dueEntries: Array<{ id: string; nextReviewDate: string; idx: number }> = [];
  const unseen: string[] = [];
  const upcoming: string[] = [];

  terms.forEach((term, idx) => {
    const p = progressMap[term.id];
    if (isCardDue(p, today)) {
      dueEntries.push({ id: term.id, nextReviewDate: p?.nextReviewDate ?? today, idx });
    } else if (isCardUnseen(p)) {
      unseen.push(term.id);
    } else {
      upcoming.push(term.id);
    }
  });

  dueEntries.sort((a, b) => {
    if (a.nextReviewDate !== b.nextReviewDate) {
      return a.nextReviewDate.localeCompare(b.nextReviewDate);
    }
    return a.idx - b.idx;
  });

  const due = dueEntries.map((entry) => entry.id);
  const mixed: string[] = [];
  let di = 0;
  let ui = 0;
  while (di < due.length || ui < unseen.length) {
    for (let k = 0; k < 2 && di < due.length; k += 1) {
      mixed.push(due[di]);
      di += 1;
    }
    if (ui < unseen.length) {
      mixed.push(unseen[ui]);
      ui += 1;
    }
  }

  return [...mixed, ...upcoming];
}

function captureMainDeckBookmark(session: SessionState): MainDeckBookmark | null {
  const deckIds = [...session.currentDeckIds];
  if (deckIds.length === 0) return null;
  const termId =
    session.currentTermId && deckIds.includes(session.currentTermId)
      ? session.currentTermId
      : deckIds[session.deckIndex] ?? deckIds[0];
  const deckIndex = Math.max(deckIds.indexOf(termId), 0);
  return {
    deckIds,
    termId,
    deckIndex,
    mode: session.mode,
  };
}

function resolveBookmarkInTerms(
  bookmark: MainDeckBookmark | null | undefined,
  terms: Term[]
): { deckIds: string[]; deckIndex: number; termId: string; mode?: DeckMode } | null {
  if (!Array.isArray(bookmark?.deckIds)) return null;
  const validIds = new Set(terms.map((t) => t.id));
  const cleaned = [...new Set(bookmark.deckIds.filter((id) => validIds.has(id)))];
  if (cleaned.length === 0) return null;
  const present = new Set(cleaned);
  const missing = terms.map((t) => t.id).filter((id) => !present.has(id));
  const deckIds = [...cleaned, ...missing];
  const idx = validIds.has(bookmark.termId) ? deckIds.indexOf(bookmark.termId) : -1;
  const fallbackIndex = Number.isInteger(bookmark.deckIndex) ? bookmark.deckIndex : 0;
  const safeIndex = idx >= 0 ? idx : Math.min(Math.max(fallbackIndex, 0), deckIds.length - 1);
  return {
    deckIds,
    deckIndex: safeIndex,
    termId: deckIds[safeIndex],
    mode: bookmark.mode,
  };
}

function advanceDeckIndex(
  prev: SessionState,
  fromIndex: number
): { nextIndex: number; completedMessage: string | null } {
  const len = prev.currentDeckIds.length;
  if (len === 0) {
    return { nextIndex: 0, completedMessage: 'Bu destede terim bulunmuyor.' };
  }
  if (fromIndex + 1 < len) {
    return { nextIndex: fromIndex + 1, completedMessage: null };
  }
  if (prev.customDeckFilter) {
    return {
      nextIndex: fromIndex,
      completedMessage: 'Seçili destedeki tüm kartları tamamladın.',
    };
  }
  return { nextIndex: 0, completedMessage: null };
}

/**
 * Kaydedilmiş oturumu geri yükler:
 * - Aynı gün devam eden oturumu terim kimliğiyle (`currentTermId`) geri yükler;
 *   eski kayıtlarda terim kimliğini `currentDeckIds[deckIndex]` üzerinden çıkarır.
 * - Yeni gün başladığında zamanı gelen tekrarları öne alır ve ilk uygun karttan başlar.
 * - Yarım mini testi aynı soru ve kaydedilmiş yanıtlarla sürdürür.
 */
export function restoreSessionState(
  persistedSession: SessionState | null | undefined,
  progressMap: Record<string, TermProgress>,
  terms: Term[],
  todayKey: string
): SessionState {
  if (!persistedSession || !persistedSession.sessionInitialized) {
    const hasHistory = Object.values(progressMap).some(
      (p) => p.seen || p.selfStatus !== 'none' || p.nextReviewDate
    );
    const initial = createInitialSession(terms, todayKey);
    return hasHistory ? { ...initial, swipeHintSeen: true } : initial;
  }

  const validIds = new Set(terms.map((t) => t.id));
  const rawDeck = Array.isArray(persistedSession.currentDeckIds)
    ? persistedSession.currentDeckIds
    : [];
  const cleanIds = (ids: string[]) =>
    Array.isArray(ids) ? [...new Set(ids.filter((id) => validIds.has(id)))] : [];
  const cleanedDeck = cleanIds(rawDeck);
  const savedTermId = persistedSession.currentTermId === undefined
    ? rawDeck[persistedSession.deckIndex]
    : persistedSession.currentTermId;
  const activeQuiz = isResumableQuiz(persistedSession.activeQuiz)
    ? persistedSession.activeQuiz
    : null;
  const customDeckFilter = cleanedDeck.length ? persistedSession.customDeckFilter ?? null : null;
  const effectiveOrderDate = getEffectiveDeckOrderDate(persistedSession);
  const reorder = !activeQuiz && !customDeckFilter && effectiveOrderDate !== todayKey;

  // Yarım test ve kişisel deste, gün değişiminden sonra da aynı kartta sürer.
  // Yeni içerik yalnızca ana desteye eklenir.
  let deckIds = cleanedDeck;
  if (reorder || !deckIds.length) {
    deckIds = orderDeckWithDueFirst(terms, progressMap, todayKey);
  } else if (!customDeckFilter) {
    const present = new Set(deckIds);
    deckIds = [...deckIds, ...Array.from(validIds).filter((id) => !present.has(id))];
  }
  const deckIndex = !reorder && savedTermId ? Math.max(0, deckIds.indexOf(savedTermId)) : 0;
  const hasHistory = Object.values(progressMap).some(
    (p) => p.seen || p.selfStatus !== 'none' || p.nextReviewDate
  );
  const returnBookmark = persistedSession.returnToMainDeck;
  return {
    ...persistedSession,
    currentDeckIds: deckIds,
    deckIndex,
    currentTermId: deckIds[deckIndex] ?? null,
    customDeckFilter,
    deckCompletedMessage: customDeckFilter && typeof persistedSession.deckCompletedMessage === 'string'
      ? persistedSession.deckCompletedMessage
      : null,
    savedMainDeck: customDeckFilter ? persistedSession.savedMainDeck ?? null : null,
    returnToMainDeck: !reorder && !customDeckFilter && returnBookmark &&
      validIds.has(returnBookmark.termId) && returnBookmark.termId !== deckIds[deckIndex]
      ? returnBookmark
      : null,
    swipeHintSeen: persistedSession.swipeHintSeen ?? hasHistory,
    activeQuiz,
    lastSessionDate: todayKey,
    deckOrderDate: reorder ? todayKey : effectiveOrderDate,
    roundEvaluatedIds: cleanIds(persistedSession.roundEvaluatedIds),
    usedQuestionIds: Array.isArray(persistedSession.usedQuestionIds)
      ? persistedSession.usedQuestionIds
      : [],
  };
}

export interface EvaluateCardResult {
  next: CoreAppState;
  updatedProgress: TermProgress | null;
  toastMessage: string | null;
  openedQuiz: boolean;
}

export function applyCardEvaluation(
  state: CoreAppState,
  action: 'know' | 'repeat',
  content: ValidatedContent,
  todayKey: string,
  now: number = Date.now(),
  rng: () => number = Math.random,
  expectedTermId?: string
): EvaluateCardResult {
  const { session, stats, progressMap } = state;
  if (session.activeQuiz || session.deckCompletedMessage) {
    return { next: state, updatedProgress: null, toastMessage: null, openedQuiz: false };
  }

  const currentId =
    session.currentDeckIds[session.deckIndex] ??
    session.currentTermId ??
    session.currentDeckIds[0];
  if (expectedTermId && currentId !== expectedTermId) {
    return { next: state, updatedProgress: null, toastMessage: null, openedQuiz: false };
  }
  const currentTerm = currentId ? content.termsById[currentId] : undefined;
  if (!currentTerm) {
    return { next: state, updatedProgress: null, toastMessage: null, openedQuiz: false };
  }

  const prevProgress = progressMap[currentTerm.id] ?? createEmptyProgress(currentTerm.id);
  const gainedXp = prevProgress.discoveryXpAwarded ? 0 : DISCOVERY_XP;

  const updatedProgress = applyCardSrsOutcome(prevProgress, action, todayKey, now);

  const nextProgressMap: Record<string, TermProgress> = {
    ...progressMap,
    [currentTerm.id]: updatedProgress,
  };

  const todayList = stats.dailyEvaluatedByDate[todayKey] ?? [];
  const addedToDaily = !todayList.includes(currentTerm.id);
  const nextTodayList = addedToDaily ? [...todayList, currentTerm.id] : todayList;

  const nextStats: AppStats = {
    ...stats,
    xp: stats.xp + gainedXp,
    dailyEvaluatedByDate: {
      ...stats.dailyEvaluatedByDate,
      [todayKey]: nextTodayList,
    },
  };

  const nextRoundIds = session.roundEvaluatedIds.includes(currentTerm.id)
    ? session.roundEvaluatedIds
    : [...session.roundEvaluatedIds, currentTerm.id];

  let { nextIndex, completedMessage } = advanceDeckIndex(session, session.deckIndex);
  let nextTermId = session.currentDeckIds[nextIndex] ?? null;
  let nextReturnToMainDeck: MainDeckBookmark | null = session.returnToMainDeck ?? null;
  if (!session.customDeckFilter && session.returnToMainDeck) {
    const returnIdx = session.currentDeckIds.indexOf(session.returnToMainDeck.termId);
    if (returnIdx >= 0) {
      nextIndex = returnIdx;
      nextTermId = session.currentDeckIds[returnIdx];
    } else {
      nextIndex = Math.min(Math.max(session.returnToMainDeck.deckIndex, 0), Math.max(session.currentDeckIds.length - 1, 0));
      nextTermId = session.currentDeckIds[nextIndex] ?? null;
    }
    completedMessage = null;
    nextReturnToMainDeck = null;
  }

  const nextSession: SessionState = {
    ...session,
    deckIndex: nextIndex,
    currentTermId: nextTermId,
    deckCompletedMessage: completedMessage,
    returnToMainDeck: nextReturnToMainDeck,
    roundEvaluatedIds: nextRoundIds.length >= ROUND_SIZE ? [] : nextRoundIds,
    lastSessionDate: todayKey,
    swipeHintSeen: true,
  };
  // Destenin sonuna gelmek tek başına yeterli değil (rastgele veya kişisel deste).
  if (!session.discoveryCelebration && !prevProgress.discoveryXpAwarded &&
      content.terms.every((term) => nextProgressMap[term.id]?.discoveryXpAwarded)) {
    nextSession.discoveryCelebration = 'pending';
  }

  if (nextRoundIds.length >= ROUND_SIZE) {
    const seenTermIds = Object.values(nextProgressMap)
      .filter((p) => p.seen || p.selfStatus !== 'none')
      .map((p) => p.termId);
    const dueSeenTermIds = Object.values(nextProgressMap)
      .filter((p) => (p.seen || p.selfStatus !== 'none') && isCardDue(p, todayKey))
      .map((p) => p.termId);

    const quiz = buildMiniQuiz(
      nextRoundIds,
      session.currentDeckIds,
      content.questions,
      session.usedQuestionIds,
      rng,
      { seenTermIds, dueSeenTermIds }
    );

    if (quiz) {
      const addedUsed = quiz.items.map((item) => item.question.id);
      const nextUsedIds = quiz.usedQuestionIdsReset
        ? Array.from(new Set(addedUsed))
        : Array.from(new Set([...session.usedQuestionIds, ...addedUsed]));
      return {
        next: {
          progressMap: nextProgressMap,
          stats: nextStats,
          session: { ...nextSession, usedQuestionIds: nextUsedIds, activeQuiz: quiz },
          // Mini test başladığında önceki değerlendirmeye ait geri alma kaydını geçersiz kıl
          undoSnapshot: null,
        },
        updatedProgress,
        toastMessage: null,
        openedQuiz: true,
      };
    }

    const snapshot: UndoSnapshot = {
      termId: currentTerm.id,
      deckIndex: session.deckIndex,
      previousTermId: currentTerm.id,
      previousProgress: { ...prevProgress },
      xpDelta: gainedXp,
      dateKey: todayKey,
      addedToDaily,
      previousRoundEvaluatedIds: [...session.roundEvaluatedIds],
      previousDeckCompletedMessage: session.deckCompletedMessage ?? null,
      previousReturnToMainDeck: session.returnToMainDeck ?? null,
      action,
    };

    return {
      next: {
        progressMap: nextProgressMap,
        stats: nextStats,
        session: nextSession,
        undoSnapshot: snapshot,
      },
      updatedProgress,
      toastMessage: completedMessage
        ? 'Tur tamamlandı.'
        : 'Bu deste için yeni soru kalmadı; kartlarla devam ediliyor.',
      openedQuiz: false,
    };
  }

  const snapshot: UndoSnapshot = {
    termId: currentTerm.id,
    deckIndex: session.deckIndex,
    previousTermId: currentTerm.id,
    previousProgress: { ...prevProgress },
    xpDelta: gainedXp,
    dateKey: todayKey,
    addedToDaily,
    previousRoundEvaluatedIds: [...session.roundEvaluatedIds],
    previousDeckCompletedMessage: session.deckCompletedMessage ?? null,
    previousReturnToMainDeck: session.returnToMainDeck ?? null,
    action,
  };

  return {
    next: {
      progressMap: nextProgressMap,
      stats: nextStats,
      session: nextSession,
      undoSnapshot: snapshot,
    },
    updatedProgress,
    toastMessage:
      action === 'repeat'
        ? gainedXp > 0
          ? 'Tekrar listene eklendi · +1 çentik'
          : 'Tekrar listene eklendi.'
        : gainedXp > 0
          ? 'Biliyorum olarak işaretlendi · +1 çentik'
          : 'Biliyorum olarak işaretlendi.',
    openedQuiz: false,
  };
}

function canUndoCard({ undoSnapshot, progressMap, session }: CoreAppState): boolean {
  if (!undoSnapshot || session.activeQuiz) return false;
  const current = progressMap[undoSnapshot.termId];
  const before = undoSnapshot.previousProgress;
  // Başka sekmenin aynı karttaki değerlendirmesi veya test yanıtı daha günceldir.
  return current?.selfStatus === undoSnapshot.action &&
    current.verifiedCorrectCount === before.verifiedCorrectCount &&
    current.verifiedWrongCount === before.verifiedWrongCount;
}

/** Son kart değerlendirmesini geri alırken test sonuçlarını korur. */
export function applyUndo(state: CoreAppState): {
  next: CoreAppState;
  restoredProgress: TermProgress | null;
} {
  const { undoSnapshot, session, stats, progressMap } = state;
  if (!undoSnapshot || !canUndoCard(state)) {
    return { next: state, restoredProgress: null };
  }

  const restoredProgress: TermProgress = {
    ...undoSnapshot.previousProgress,
    // Yer imleri değerlendirmeden bağımsız olarak değiştirilebilir.
    saved: progressMap[undoSnapshot.termId]?.saved ?? undoSnapshot.previousProgress.saved,
  };
  const nextProgressMap: Record<string, TermProgress> = {
    ...progressMap,
    [undoSnapshot.termId]: restoredProgress,
  };

  const prevDayList = stats.dailyEvaluatedByDate[undoSnapshot.dateKey] ?? [];
  const nextDayList = undoSnapshot.addedToDaily
    ? prevDayList.filter((id) => id !== undoSnapshot.termId)
    : prevDayList;

  const nextStats: AppStats = {
    ...stats,
    xp: Math.max(0, stats.xp - undoSnapshot.xpDelta),
    dailyEvaluatedByDate: {
      ...stats.dailyEvaluatedByDate,
      [undoSnapshot.dateKey]: nextDayList,
    },
  };

  const safeIndex = Math.min(
    Math.max(undoSnapshot.deckIndex, 0),
    Math.max(session.currentDeckIds.length - 1, 0)
  );
  const restoredTermId =
    undoSnapshot.previousTermId && session.currentDeckIds.includes(undoSnapshot.previousTermId)
      ? undoSnapshot.previousTermId
      : session.currentDeckIds[safeIndex] ?? null;

  return {
    next: {
      progressMap: nextProgressMap,
      stats: nextStats,
      session: {
        ...session,
        deckIndex:
          restoredTermId && session.currentDeckIds.indexOf(restoredTermId) >= 0
            ? session.currentDeckIds.indexOf(restoredTermId)
            : safeIndex,
        currentTermId: restoredTermId,
        deckCompletedMessage: undoSnapshot.previousDeckCompletedMessage,
        returnToMainDeck:
          undoSnapshot.previousReturnToMainDeck !== undefined
            ? undoSnapshot.previousReturnToMainDeck
            : session.returnToMainDeck ?? null,
        roundEvaluatedIds: [...undoSnapshot.previousRoundEvaluatedIds],
      },
      undoSnapshot: null,
    },
    restoredProgress,
  };
}

export function applyQuizAnswer(
  state: CoreAppState,
  optionId: string,
  todayKey: string,
  now: number = Date.now()
): { next: CoreAppState; updatedProgress: TermProgress | null } {
  const quiz = state.session.activeQuiz;
  if (!quiz || quiz.completed) {
    return { next: state, updatedProgress: null };
  }
  const item = quiz.items[quiz.currentIndex];
  if (!item || item.selectedOptionId || !item.question.options.some((opt) => opt.id === optionId)) {
    return { next: state, updatedProgress: null };
  }

  const isCorrect = optionId === item.question.correctOptionId;
  const termId = item.question.termId;
  const prevProgress = state.progressMap[termId] ?? createEmptyProgress(termId);
  const updatedProgress = applyQuizOutcome(prevProgress, isCorrect, todayKey, now);

  const items = quiz.items.map((entry, idx) =>
    idx === quiz.currentIndex
      ? { ...entry, selectedOptionId: optionId, isCorrect }
      : entry
  );

  return {
    next: {
      progressMap: {
        ...state.progressMap,
        [termId]: updatedProgress,
      },
      stats: {
        ...state.stats,
        quizAnsweredCount: state.stats.quizAnsweredCount + 1,
        quizCorrectCount: state.stats.quizCorrectCount + (isCorrect ? 1 : 0),
      },
      session: {
        ...state.session,
        activeQuiz: { ...quiz, items },
      },
      undoSnapshot: null,
    },
    updatedProgress,
  };
}

export function applyQuizAdvance(state: CoreAppState): CoreAppState {
  const quiz = state.session.activeQuiz;
  if (!quiz || quiz.completed || !quiz.items[quiz.currentIndex]?.selectedOptionId) return state;
  const nextIdx = quiz.currentIndex + 1;
  if (nextIdx >= quiz.items.length) {
    return {
      ...state,
      session: {
        ...state.session,
        activeQuiz: { ...quiz, completed: true },
      },
      undoSnapshot: null,
    };
  }
  return {
    ...state,
    session: {
      ...state.session,
      activeQuiz: { ...quiz, currentIndex: nextIdx },
    },
    undoSnapshot: null,
  };
}

export function applySkipQuiz(
  state: CoreAppState,
  terms?: Term[],
  todayKey?: string
): CoreAppState {
  return applyCloseQuizToDeck(state, terms, todayKey);
}

export function applyCloseQuizToDeck(
  state: CoreAppState,
  terms?: Term[],
  todayKey?: string
): CoreAppState {
  const needsReorder =
    !state.session.customDeckFilter &&
    Boolean(terms && todayKey) &&
    getEffectiveDeckOrderDate(state.session) !== todayKey;

  if (needsReorder && terms && todayKey) {
    const ordered = orderDeckWithDueFirst(terms, state.progressMap, todayKey);
    return {
      ...state,
      session: {
        ...state.session,
        currentDeckIds: ordered,
        deckIndex: 0,
        currentTermId: ordered[0] ?? null,
        deckCompletedMessage: null,
        returnToMainDeck: null,
        activeQuiz: null,
        roundEvaluatedIds: [],
        lastSessionDate: todayKey,
        deckOrderDate: todayKey,
      },
      undoSnapshot: null,
    };
  }

  return {
    ...state,
    session: {
      ...state.session,
      activeQuiz: null,
      roundEvaluatedIds: [],
      // deckCompletedMessage korunur: 5 kartlık kişisel destede testten çıkınca tamamlama ekranı açılır
    },
    undoSnapshot: null,
  };
}

export function applyStudyWrongQuizTerms(
  state: CoreAppState,
  termsById: Record<string, Term>
): { next: CoreAppState; started: boolean } {
  const wrongIds = (state.session.activeQuiz?.items ?? [])
    .filter((item) => item.isCorrect === false)
    .map((item) => item.question.termId);

  const uniqueIds = Array.from(new Set(wrongIds)).filter((id) => Boolean(termsById[id]));
  if (uniqueIds.length === 0) {
    return { next: applyCloseQuizToDeck(state), started: false };
  }

  const savedMainDeck = !state.session.customDeckFilter
    ? state.session.returnToMainDeck ?? captureMainDeckBookmark(state.session)
    : state.session.savedMainDeck ?? null;

  return {
    next: {
      ...state,
      session: {
        ...state.session,
        currentDeckIds: uniqueIds,
        deckIndex: 0,
        currentTermId: uniqueIds[0] ?? null,
        deckCompletedMessage: null,
        customDeckFilter: 'repeat',
        savedMainDeck,
        returnToMainDeck: null,
        mode: 'study',
        activeQuiz: null,
        roundEvaluatedIds: [],
      },
      undoSnapshot: null,
    },
    started: true,
  };
}

export function applyOpenTermInDeck(
  state: CoreAppState,
  termId: string,
  terms: Term[],
  preferredMode?: DeckMode
): CoreAppState {
  const { session } = state;
  const idx = session.currentDeckIds.indexOf(termId);
  if (idx >= 0 && !session.activeQuiz) {
    const currentId = session.currentTermId ?? session.currentDeckIds[session.deckIndex];
    const returnBookmark = !session.customDeckFilter && termId !== currentId
      ? session.returnToMainDeck ?? captureMainDeckBookmark(session)
      : session.returnToMainDeck;
    return {
      ...state,
      session: {
        ...session,
        deckIndex: idx,
        currentTermId: termId,
        deckCompletedMessage: null,
        returnToMainDeck: returnBookmark && returnBookmark.termId !== termId ? returnBookmark : null,
        mode: preferredMode ?? session.mode,
      },
    };
  }

  const savedResolved = resolveBookmarkInTerms(session.savedMainDeck, terms);
  const fullIds = savedResolved ? savedResolved.deckIds : terms.map((t) => t.id);
  const fullIdx = Math.max(fullIds.indexOf(termId), 0);
  const returnBookmark = !session.customDeckFilter
    ? session.returnToMainDeck ?? captureMainDeckBookmark(session)
    : session.savedMainDeck ?? null;

  return {
    ...state,
    session: {
      ...session,
      currentDeckIds: fullIds,
      deckIndex: fullIdx,
      currentTermId: fullIds[fullIdx] ?? null,
      deckCompletedMessage: null,
      customDeckFilter: null,
      savedMainDeck: null,
      returnToMainDeck: returnBookmark && returnBookmark.termId !== termId ? returnBookmark : null,
      activeQuiz: null,
      mode: preferredMode ?? session.mode,
    },
    undoSnapshot: null,
  };
}

export function applyStartCustomDeck(
  state: CoreAppState,
  filter: CustomDeckFilter,
  terms: Term[],
  todayKey: string
): { next: CoreAppState; started: boolean } {
  const ids = terms
    .filter((term) => {
      const p = state.progressMap[term.id];
      if (filter === 'saved') return Boolean(p?.saved);
      if (filter === 'repeat') return p?.selfStatus === 'repeat' || isCardDue(p, todayKey);
      return p?.selfStatus === 'know';
    })
    .map((t) => t.id);

  if (ids.length === 0) {
    return { next: state, started: false };
  }

  const savedMainDeck = !state.session.customDeckFilter
    ? state.session.returnToMainDeck ?? captureMainDeckBookmark(state.session)
    : state.session.savedMainDeck ?? null;

  return {
    next: {
      ...state,
      session: {
        ...state.session,
        currentDeckIds: ids,
        deckIndex: 0,
        currentTermId: ids[0] ?? null,
        deckCompletedMessage: null,
        customDeckFilter: filter,
        savedMainDeck,
        returnToMainDeck: null,
        mode: 'study',
        roundEvaluatedIds: [],
        activeQuiz: null,
      },
      undoSnapshot: null,
    },
    started: true,
  };
}

export function applyExitCustomDeck(
  state: CoreAppState,
  terms: Term[],
  todayKey: string
): CoreAppState {
  const needsReorder = getEffectiveDeckOrderDate(state.session) !== todayKey;
  if (needsReorder) {
    const ordered = orderDeckWithDueFirst(terms, state.progressMap, todayKey);
    const mode = state.session.savedMainDeck?.mode ?? state.session.mode;
    return {
      ...state,
      session: {
        ...state.session,
        currentDeckIds: ordered,
        deckIndex: 0,
        currentTermId: ordered[0] ?? null,
        deckCompletedMessage: null,
        customDeckFilter: null,
        savedMainDeck: null,
        returnToMainDeck: null,
        roundEvaluatedIds: [],
        activeQuiz: null,
        lastSessionDate: todayKey,
        deckOrderDate: todayKey,
        mode,
      },
      undoSnapshot: null,
    };
  }

  const restored = resolveBookmarkInTerms(state.session.savedMainDeck, terms);
  const deckIds = restored
    ? restored.deckIds
    : orderDeckWithDueFirst(terms, state.progressMap, todayKey);
  const deckIndex = restored ? restored.deckIndex : 0;
  const termId = restored ? restored.termId : deckIds[0] ?? null;
  const mode = restored?.mode ?? state.session.mode;

  return {
    ...state,
    session: {
      ...state.session,
      currentDeckIds: deckIds,
      deckIndex,
      currentTermId: termId,
      deckCompletedMessage: null,
      customDeckFilter: null,
      savedMainDeck: null,
      returnToMainDeck: null,
      roundEvaluatedIds: [],
      activeQuiz: null,
      mode,
    },
    undoSnapshot: null,
  };
}

/**
 * Sayfaya dönüşte gün değişmişse bellekteki durum üzerinde yeni günün sırasını kurar.
 * Yarım mini testi ve açık kişisel desteyi bozmaz.
 */
export function applyDayRollover(
  state: CoreAppState,
  terms: Term[],
  nextTodayKey: string
): CoreAppState {
  const effectiveOrderDate = getEffectiveDeckOrderDate(state.session);
  if (effectiveOrderDate === nextTodayKey) {
    return state;
  }

  const hasActiveQuiz = Boolean(
    state.session.activeQuiz && !state.session.activeQuiz.completed
  );
  if (hasActiveQuiz || state.session.customDeckFilter) {
    return {
      ...state,
      session: {
        ...state.session,
        lastSessionDate: nextTodayKey,
        deckOrderDate: effectiveOrderDate,
      },
    };
  }

  const ordered = orderDeckWithDueFirst(terms, state.progressMap, nextTodayKey);
  return {
    ...state,
    session: {
      ...state.session,
      currentDeckIds: ordered,
      deckIndex: 0,
      currentTermId: ordered[0] ?? null,
      deckCompletedMessage: null,
      returnToMainDeck: null,
      lastSessionDate: nextTodayKey,
      deckOrderDate: nextTodayKey,
    },
    undoSnapshot: null,
  };
}

export function applyDismissSwipeHint(state: CoreAppState): CoreAppState {
  if (state.session.swipeHintSeen) return state;
  return {
    ...state,
    session: {
      ...state.session,
      swipeHintSeen: true,
    },
  };
}

export interface UseAppStateResult {
  ready: boolean;
  view: ViewId;
  setView: (view: ViewId) => void;
  mode: DeckMode;
  setMode: (mode: DeckMode) => void;
  isFlipped: boolean;
  setIsFlipped: (flipped: boolean) => void;
  toggleFlip: () => void;
  currentDeckTerms: Term[];
  currentDeckIndex: number;
  currentTerm: Term | null;
  customDeckFilter: CustomDeckFilter | null;
  sessionCompleteMessage: string | null;
  activeQuiz: SessionState['activeQuiz'];
  progressMap: Record<string, TermProgress>;
  stats: AppStats;
  todayKey: string;
  todayEvaluatedCount: number;
  roundEvaluatedCount: number;
  savedCount: number;
  repeatCount: number;
  knownCount: number;
  dueCount: number;
  verifiedCount: number;
  evaluatedUniqueCount: number;
  quizAccuracy: number | null;
  celebrationPending: boolean;
  markCelebrationSeen: () => void;
  canUndo: boolean;
  showSwipeHint: boolean;
  dismissSwipeHint: () => void;
  storageWarning: boolean;
  dismissStorageWarning: () => void;
  toast: string | null;
  showToast: (msg: string) => void;
  detailTermId: string | null;
  openDetail: (termId: string) => void;
  closeDetail: () => void;
  evaluateCard: (action: 'know' | 'repeat', expectedTermId?: string) => void;
  undo: () => void;
  toggleSave: (termId: string) => void;
  pickRandom: () => void;
  openTermInDeck: (termId: string, preferredMode?: DeckMode) => void;
  startCustomDeck: (filter: CustomDeckFilter) => void;
  exitCustomDeck: () => void;
  restartMainDeck: () => void;
  answerQuiz: (optionId: string) => void;
  advanceQuiz: () => void;
  skipQuiz: () => void;
  studyWrongQuizTerms: () => void;
  closeQuizToDeck: () => void;
  resetProgress: (clearBookmarks: boolean) => Promise<boolean>;
  markDeckCardResetKey: number;
}

export function useAppState(content: ValidatedContent): UseAppStateResult {
  const [todayKey, setTodayKey] = useState<string>(() => getLocalDateKey());
  const todayKeyRef = useRef(todayKey);
  todayKeyRef.current = todayKey;

  const [ready, setReady] = useState(false);
  const readyRef = useRef(ready);
  readyRef.current = ready;
  const resetLockedRef = useRef(false);

  const [storageWarning, setStorageWarning] = useState(false);
  const storageReadyRef = useRef(false);
  const transactionalSessionRef = useRef<SessionState | null>(null);

  const [view, setViewState] = useState<ViewId>('discover');
  const [isFlipped, setIsFlipped] = useState(false);
  const [detailTermId, setDetailTermId] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [markDeckCardResetKey, setMarkDeckCardResetKey] = useState(0);

  const [core, setCore] = useState<CoreAppState>(() => ({
    progressMap: {},
    stats: createInitialStats(),
    session: createInitialSession(content.terms, todayKey),
    undoSnapshot: null,
  }));

  const coreRef = useRef(core);
  coreRef.current = core;

  const commitCore = useCallback((next: CoreAppState) => {
    coreRef.current = next;
    setCore(next);
  }, []);

  /**
   * Eylem sırasında gece yarısı geçilmişse gün anahtarını günceller;
   * ekrandaki kart sırasını veya konumu değiştirmez.
   */
  const syncLiveTodayForAction = useCallback((): string => {
    const liveToday = getLocalDateKey();
    if (liveToday !== todayKeyRef.current) {
      todayKeyRef.current = liveToday;
      setTodayKey(liveToday);
    }
    const currSession = coreRef.current.session;
    if (currSession.lastSessionDate !== liveToday) {
      const preservedOrderDate = getEffectiveDeckOrderDate(currSession);
      commitCore({
        ...coreRef.current,
        session: {
          ...currSession,
          lastSessionDate: liveToday,
          deckOrderDate: preservedOrderDate,
        },
      });
    }
    return liveToday;
  }, [commitCore]);

  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
  }, []);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null);
      toastTimerRef.current = null;
    }, 2200);
  }, []);

  // Yalnızca ilk açılışta IndexedDB'den yükle (gün değişiminde yeniden yükleme yapma)
  useEffect(() => {
    let cancelled = false;
    const initialToday = getLocalDateKey();
    loadPersistedData()
      .catch(() => ({ progressMap: {}, stats: null, session: null, storageAvailable: false }))
      .then((persisted) => {
        if (cancelled) return;
        storageReadyRef.current = persisted.storageAvailable;
        setStorageWarning(!persisted.storageAvailable);
        if (persisted.storageAvailable) {
          void requestPersistentStorage();
        }
        const { progressMap: nextProgress, migratedItems } = migrateLegacyProgressMap(
          persisted.progressMap ?? {},
          initialToday
        );
        for (const item of migratedItems) {
          void saveProgressItem(item).then((ok) => {
            if (!ok) setStorageWarning(true);
          });
        }
        const nextStats = persisted.stats ?? createInitialStats();
        const nextSession = restoreSessionState(
          persisted.session,
          nextProgress,
          content.terms,
          initialToday
        );

        todayKeyRef.current = initialToday;
        setTodayKey(initialToday);
        commitCore({
          progressMap: nextProgress,
          stats: nextStats,
          session: nextSession,
          undoSnapshot: null,
        });
        readyRef.current = true;
        setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, [content.terms, commitCore]);

  // Sayfa açık kalırsa sayaçları yerel gece yarısında yenile. Açık kartı,
  // deste sırasını ve devam eden mini testi kullanıcı etkileşimi olmadan değiştirme.
  useEffect(() => {
    if (!ready) return;
    let timer: number;
    const refreshDate = () => {
      const now = new Date();
      const key = getLocalDateKey(now);
      if (todayKeyRef.current !== key) {
        todayKeyRef.current = key;
        setTodayKey(key);
      }
      const midnight = new Date(now);
      midnight.setHours(24, 0, 0, 0);
      timer = window.setTimeout(refreshDate, midnight.getTime() - now.getTime());
    };
    refreshDate();
    return () => window.clearTimeout(timer);
  }, [ready]);

  // Sayfaya geri dönüldüğünde gün değişmişse yeni gün sırasını uygula
  useEffect(() => {
    const checkRollover = () => {
      if (!readyRef.current || resetLockedRef.current) return;
      const liveToday = getLocalDateKey();
      if (liveToday === getEffectiveDeckOrderDate(coreRef.current.session)) {
        if (liveToday !== todayKeyRef.current) {
          todayKeyRef.current = liveToday;
          setTodayKey(liveToday);
        }
        return;
      }
      const prev = coreRef.current;
      const next = applyDayRollover(prev, content.terms, liveToday);
      todayKeyRef.current = liveToday;
      setTodayKey(liveToday);
      commitCore(next);
      if (
        next.session.currentTermId !== prev.session.currentTermId &&
        !next.session.activeQuiz
      ) {
        setIsFlipped(false);
        setMarkDeckCardResetKey((k) => k + 1);
      }
    };

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        checkRollover();
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', checkRollover);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', checkRollover);
    };
  }, [content.terms, commitCore]);

  // Değerlendirme, geri alma ve mini test yanıtı için konumu da aynı işlemde yaz.
  const commitLearningStep = useCallback((
    next: CoreAppState,
    item: TermProgress,
    delta: StatsDelta
  ) => {
    transactionalSessionRef.current = next.session;
    commitCore(next);
    if (!storageReadyRef.current) return;
    void commitProgressAndStatsTransaction(item, delta, {
      session: next.session,
      guardDiscoveryXpTermId: (delta.xpDelta ?? 0) > 0 ? item.termId : undefined,
    }).then(({ stats, ok }) => {
      if (!ok) {
        setStorageWarning(true);
        return;
      }
      // Geciken bir işlem daha yeni, henüz yazılmakta olan sayacı geri almasın.
      const curr = coreRef.current;
      if (curr.stats === next.stats && !resetLockedRef.current) {
        commitCore({ ...curr, stats });
      }
    });
  }, [commitCore]);

  // İlk okuma başarısızsa boş oturumla eski kaydın üzerine yazma.
  useEffect(() => {
    if (!ready || !storageReadyRef.current || resetLockedRef.current ||
        core.session === transactionalSessionRef.current) return;
    void saveMetaValue('session', core.session).then((ok) => {
      if (!ok) setStorageWarning(true);
    });
  }, [ready, core.session]);

  // Başka sekmede ilerleme sıfırlandığında eski veriyi birleştirmeden yenile
  useEffect(() => {
    return subscribeStorageReset(() => {
      resetLockedRef.current = true;
      window.location.reload();
    });
  }, []);

  // Diğer sekmelerden gelen güncelleme bildirimlerini dinle ve progressMap + stats birleştir
  useEffect(() => {
    return subscribeStorageSync(() => {
      if (!readyRef.current || !storageReadyRef.current || resetLockedRef.current) return;
      void loadPersistedData().then((persisted) => {
        if (!persisted.storageAvailable || resetLockedRef.current) return;
        const curr = coreRef.current;
        commitCore({
          ...curr,
          progressMap: { ...curr.progressMap, ...persisted.progressMap },
          stats: persisted.stats ?? curr.stats,
        });
      });
    });
  }, [commitCore]);

  const { progressMap, stats, session } = core;

  const currentDeckTerms = useMemo(() => {
    return session.currentDeckIds
      .map((id) => content.termsById[id])
      .filter((t): t is Term => Boolean(t));
  }, [content.termsById, session.currentDeckIds]);

  const sessionCompleteMessage = session.activeQuiz
    ? null
    : session.deckCompletedMessage ?? null;

  const currentTerm = sessionCompleteMessage
    ? null
    : currentDeckTerms[session.deckIndex] ?? currentDeckTerms[0] ?? null;

  const setView = useCallback((nextView: ViewId) => {
    setViewState(nextView);
    if (nextView === 'discover') {
      setIsFlipped(false);
    }
  }, []);

  const setMode = useCallback((nextMode: DeckMode) => {
    syncLiveTodayForAction();
    commitCore({
      ...coreRef.current,
      session: { ...coreRef.current.session, mode: nextMode },
    });
    setIsFlipped(false);
  }, [commitCore, syncLiveTodayForAction]);

  const toggleFlip = useCallback(() => {
    syncLiveTodayForAction();
    if (!coreRef.current.session.swipeHintSeen) {
      commitCore(applyDismissSwipeHint(coreRef.current));
    }
    setIsFlipped((prev) => !prev);
  }, [commitCore, syncLiveTodayForAction]);

  const dismissSwipeHint = useCallback(() => {
    syncLiveTodayForAction();
    commitCore(applyDismissSwipeHint(coreRef.current));
  }, [commitCore, syncLiveTodayForAction]);

  const openDetail = useCallback(
    (termId: string) => {
      if (content.termsById[termId]) {
        setDetailTermId(termId);
      }
    },
    [content.termsById]
  );

  const closeDetail = useCallback(() => {
    setDetailTermId(null);
  }, []);

  const toggleSave = useCallback(
    (termId: string) => {
      if (resetLockedRef.current) return;
      syncLiveTodayForAction();
      const curr = coreRef.current;
      const prev = curr.progressMap[termId] ?? createEmptyProgress(termId);
      const updated: TermProgress = {
        ...prev,
        saved: !prev.saved,
        updatedAt: Date.now(),
      };
      commitCore({
        ...curr,
        progressMap: { ...curr.progressMap, [termId]: updated },
      });
      if (storageReadyRef.current) {
        void saveProgressItem(updated).then((ok) => {
          if (!ok) setStorageWarning(true);
        });
      }
      showToast(updated.saved ? 'Destene kaydedildi.' : 'Kayıtlardan çıkarıldı.');
    },
    [commitCore, showToast, syncLiveTodayForAction]
  );

  const evaluateCard = useCallback(
    (action: 'know' | 'repeat', expectedTermId?: string) => {
      if (resetLockedRef.current) return;
      const liveToday = syncLiveTodayForAction();
      const prevCore = coreRef.current;
      const result = applyCardEvaluation(
        prevCore,
        action,
        content,
        liveToday,
        Date.now(),
        Math.random,
        expectedTermId
      );
      if (!result.updatedProgress) return;

      const xpDelta = result.next.stats.xp - prevCore.stats.xp;
      const prevDaily = prevCore.stats.dailyEvaluatedByDate[liveToday] ?? [];
      const addedToDaily = !prevDaily.includes(result.updatedProgress.termId);

      commitLearningStep(result.next, result.updatedProgress, {
        xpDelta,
        addDaily: addedToDaily
          ? { dateKey: liveToday, termId: result.updatedProgress.termId }
          : undefined,
      });
      setIsFlipped(false);
      setMarkDeckCardResetKey((k) => k + 1);
      if (result.toastMessage) {
        showToast(result.toastMessage);
      }
    },
    [commitLearningStep, content, showToast, syncLiveTodayForAction]
  );

  const undo = useCallback(() => {
    if (resetLockedRef.current) return;
    syncLiveTodayForAction();
    const prevSnapshot = coreRef.current.undoSnapshot;
    const result = applyUndo(coreRef.current);
    if (!result.restoredProgress || !prevSnapshot) return;

    commitLearningStep(result.next, result.restoredProgress, {
      xpDelta: -prevSnapshot.xpDelta,
      removeDaily: prevSnapshot.addedToDaily
        ? { dateKey: prevSnapshot.dateKey, termId: prevSnapshot.termId }
        : undefined,
    });
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
    showToast('Son değerlendirme geri alındı.');
  }, [commitLearningStep, showToast, syncLiveTodayForAction]);

  const pickRandom = useCallback(() => {
    syncLiveTodayForAction();
    const curr = coreRef.current;
    if (
      curr.session.currentDeckIds.length <= 1 ||
      curr.session.activeQuiz ||
      curr.session.deckCompletedMessage
    ) {
      return;
    }

    const deckTerms = curr.session.currentDeckIds
      .map((id) => content.termsById[id])
      .filter((t): t is Term => Boolean(t));
    const currentId = curr.session.currentDeckIds[curr.session.deckIndex];

    const unseen = deckTerms
      .map((term, idx) => ({ term, idx }))
      .filter(({ term }) => {
        const p = curr.progressMap[term.id];
        return term.id !== currentId && (!p || (!p.seen && p.selfStatus === 'none'));
      });

    const pool =
      unseen.length > 0
        ? unseen
        : deckTerms
            .map((term, idx) => ({ term, idx }))
            .filter(({ term }) => term.id !== currentId);

    const chosen = pool[Math.floor(Math.random() * pool.length)];
    if (!chosen) return;

    commitCore({
      ...curr,
      session: {
        ...curr.session,
        deckIndex: chosen.idx,
        currentTermId: chosen.term.id,
        deckCompletedMessage: null,
      },
    });
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
  }, [commitCore, content.termsById, syncLiveTodayForAction]);

  const openTermInDeck = useCallback(
    (termId: string, preferredMode?: DeckMode) => {
      syncLiveTodayForAction();
      setDetailTermId(null);
      setIsFlipped(false);
      setMarkDeckCardResetKey((k) => k + 1);
      commitCore(applyOpenTermInDeck(coreRef.current, termId, content.terms, preferredMode));
      setViewState('discover');
    },
    [commitCore, content.terms, syncLiveTodayForAction]
  );

  const startCustomDeck = useCallback(
    (filter: CustomDeckFilter) => {
      const liveToday = syncLiveTodayForAction();
      const result = applyStartCustomDeck(coreRef.current, filter, content.terms, liveToday);
      if (!result.started) {
        showToast('Bu listede henüz terim yok.');
        return;
      }

      commitCore(result.next);
      setIsFlipped(false);
      setMarkDeckCardResetKey((k) => k + 1);
      setViewState('discover');
    },
    [commitCore, content.terms, showToast, syncLiveTodayForAction]
  );

  const exitCustomDeck = useCallback(() => {
    const liveToday = syncLiveTodayForAction();
    commitCore(applyExitCustomDeck(coreRef.current, content.terms, liveToday));
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
  }, [commitCore, content.terms, syncLiveTodayForAction]);

  const restartMainDeck = useCallback(() => {
    syncLiveTodayForAction();
    const prev = coreRef.current;
    commitCore({
      ...prev,
      session: {
        ...prev.session,
        deckIndex: 0,
        currentTermId: prev.session.currentDeckIds[0] ?? null,
        deckCompletedMessage: null,
        roundEvaluatedIds: [],
        activeQuiz: null,
      },
      undoSnapshot: null,
    });
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
  }, [commitCore, syncLiveTodayForAction]);

  const answerQuiz = useCallback(
    (optionId: string) => {
      if (resetLockedRef.current) return;
      const liveToday = syncLiveTodayForAction();
      const prevStats = coreRef.current.stats;
      const result = applyQuizAnswer(coreRef.current, optionId, liveToday);
      if (!result.updatedProgress) return;
      const answeredDelta = result.next.stats.quizAnsweredCount - prevStats.quizAnsweredCount;
      const correctDelta = result.next.stats.quizCorrectCount - prevStats.quizCorrectCount;
      commitLearningStep(result.next, result.updatedProgress, {
        quizAnsweredDelta: answeredDelta,
        quizCorrectDelta: correctDelta,
      });
    },
    [commitLearningStep, syncLiveTodayForAction]
  );

  const advanceQuiz = useCallback(() => {
    commitCore(applyQuizAdvance(coreRef.current));
  }, [commitCore]);

  const skipQuiz = useCallback(() => {
    const liveToday = syncLiveTodayForAction();
    commitCore(applySkipQuiz(coreRef.current, content.terms, liveToday));
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
    showToast('Sorular geçildi. Yanlış sayılmadı.');
  }, [commitCore, content.terms, showToast, syncLiveTodayForAction]);

  const closeQuizToDeck = useCallback(() => {
    const liveToday = syncLiveTodayForAction();
    commitCore(applyCloseQuizToDeck(coreRef.current, content.terms, liveToday));
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
  }, [commitCore, content.terms, syncLiveTodayForAction]);

  const studyWrongQuizTerms = useCallback(() => {
    syncLiveTodayForAction();
    const { next } = applyStudyWrongQuizTerms(coreRef.current, content.termsById);
    commitCore(next);
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
    setViewState('discover');
  }, [commitCore, content.termsById, syncLiveTodayForAction]);

  const derived = useMemo(() => {
    let savedCount = 0;
    let repeatCount = 0;
    let knownCount = 0;
    let dueCount = 0;
    let verifiedCount = 0;
    let evaluatedUniqueCount = 0;

    for (const term of content.terms) {
      const p = progressMap[term.id];
      if (!p) continue;
      if (p.saved) savedCount += 1;
      const due = isCardDue(p, todayKey);
      if (p.selfStatus === 'repeat' || due) repeatCount += 1;
      if (p.selfStatus === 'know') knownCount += 1;
      if (due) dueCount += 1;
      if (p.isVerifiedMastered) verifiedCount += 1;
      if (p.discoveryXpAwarded) evaluatedUniqueCount += 1;
    }

    const quizAccuracy =
      stats.quizAnsweredCount > 0
        ? Math.round((stats.quizCorrectCount / stats.quizAnsweredCount) * 100)
        : null;

    return {
      savedCount,
      repeatCount,
      knownCount,
      dueCount,
      verifiedCount,
      evaluatedUniqueCount,
      quizAccuracy,
    };
  }, [content.terms, progressMap, stats.quizAnsweredCount, stats.quizCorrectCount, todayKey]);

  const markCelebrationSeen = useCallback(() => {
    const current = coreRef.current;
    if (current.session.discoveryCelebration !== 'pending') return;
    setToast(null);
    commitCore({
      ...current,
      session: { ...current.session, discoveryCelebration: 'seen' },
    });
  }, [commitCore]);

  const resetProgress = useCallback(
    async (clearBookmarks: boolean): Promise<boolean> => {
      if (resetLockedRef.current) return false;
      resetLockedRef.current = true;
      const liveToday = getLocalDateKey();
      const nextSession: SessionState = {
        ...createInitialSession(content.terms, liveToday),
        swipeHintSeen: true,
      };
      const ok = await resetAllProgressTransaction({ clearBookmarks, nextSession });
      if (!ok) {
        resetLockedRef.current = false;
        setStorageWarning(true);
        return false;
      }
      window.location.reload();
      return true;
    },
    [content.terms]
  );

  const dismissStorageWarning = useCallback(() => {
    setStorageWarning(false);
  }, []);

  return {
    ready,
    view,
    setView,
    mode: session.mode,
    setMode,
    isFlipped,
    setIsFlipped,
    toggleFlip,
    currentDeckTerms,
    currentDeckIndex: session.deckIndex,
    currentTerm,
    customDeckFilter: session.customDeckFilter,
    sessionCompleteMessage,
    activeQuiz: session.activeQuiz,
    progressMap,
    stats,
    todayKey,
    todayEvaluatedCount: (stats.dailyEvaluatedByDate[todayKey] ?? []).length,
    roundEvaluatedCount: session.roundEvaluatedIds.length,
    ...derived,
    celebrationPending: session.discoveryCelebration === 'pending' &&
      derived.evaluatedUniqueCount === content.terms.length,
    markCelebrationSeen,
    canUndo: canUndoCard(core),
    showSwipeHint: Boolean(
      ready && !session.swipeHintSeen && !session.activeQuiz && !sessionCompleteMessage
    ),
    dismissSwipeHint,
    storageWarning,
    dismissStorageWarning,
    toast,
    showToast,
    detailTermId,
    openDetail,
    closeDetail,
    evaluateCard,
    undo,
    toggleSave,
    pickRandom,
    openTermInDeck,
    startCustomDeck,
    exitCustomDeck,
    restartMainDeck,
    answerQuiz,
    advanceQuiz,
    skipQuiz,
    studyWrongQuizTerms,
    closeQuizToDeck,
    resetProgress,
    markDeckCardResetKey,
  };
}
