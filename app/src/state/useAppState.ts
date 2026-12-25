import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  loadPersistedData,
  saveMetaValue,
  saveProgressItem,
} from '../storage/db';
import type {
  AppStats,
  CustomDeckFilter,
  DeckMode,
  SessionState,
  Term,
  TermProgress,
  UndoSnapshot,
  ValidatedContent,
  ViewId,
} from '../types';
import { getLocalDateKey } from '../utils/date';
import { buildMiniQuiz } from '../utils/quizEngine';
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
    sessionInitialized: true,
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
    return createInitialSession(terms, todayKey);
  }

  const validIds = new Set(terms.map((t) => t.id));
  const rawDeck = Array.isArray(persistedSession.currentDeckIds)
    ? persistedSession.currentDeckIds
    : [];
  const cleanedDeck = rawDeck.filter((id) => validIds.has(id));

  // Açık terim kimliği: currentTermId alanı kayıtlıysa yalnızca onu kullan (silindiyse ilk geçerli karta düş);
  // eski kayıtlarda (currentTermId === undefined) eski deste ve indeks üzerinden çıkar.
  let savedTermId: string | null = null;
  if (persistedSession.currentTermId !== undefined) {
    if (persistedSession.currentTermId && validIds.has(persistedSession.currentTermId)) {
      savedTermId = persistedSession.currentTermId;
    }
  } else {
    const legacyId = rawDeck[persistedSession.deckIndex];
    if (legacyId && validIds.has(legacyId)) {
      savedTermId = legacyId;
    }
  }

  const hasActiveQuiz = Boolean(
    persistedSession.activeQuiz && !persistedSession.activeQuiz.completed
  );

  if (hasActiveQuiz) {
    const quizDeck = cleanedDeck.length > 0 ? cleanedDeck : terms.map((t) => t.id);
    const resolvedIdx = savedTermId ? quizDeck.indexOf(savedTermId) : -1;
    const safeIndex = resolvedIdx >= 0 ? resolvedIdx : 0;
    return {
      ...persistedSession,
      currentDeckIds: quizDeck,
      deckIndex: safeIndex,
      currentTermId: quizDeck[safeIndex] ?? null,
      deckCompletedMessage: persistedSession.deckCompletedMessage ?? null,
      roundEvaluatedIds: Array.isArray(persistedSession.roundEvaluatedIds)
        ? persistedSession.roundEvaluatedIds.filter((id) => validIds.has(id))
        : [],
    };
  }

  const isCustomDeckActive = Boolean(persistedSession.customDeckFilter && cleanedDeck.length > 0);
  const isSameDay = persistedSession.lastSessionDate === todayKey;

  if (isSameDay) {
    let sameDayDeck: string[];
    if (isCustomDeckActive) {
      sameDayDeck = cleanedDeck;
    } else if (cleanedDeck.length > 0) {
      const present = new Set(cleanedDeck);
      const missingNew = terms.map((t) => t.id).filter((id) => !present.has(id));
      sameDayDeck = [...cleanedDeck, ...missingNew];
    } else {
      sameDayDeck = orderDeckWithDueFirst(terms, progressMap, todayKey);
    }

    const resolvedIdx = savedTermId ? sameDayDeck.indexOf(savedTermId) : -1;
    const safeIndex = resolvedIdx >= 0 ? resolvedIdx : 0;
    return {
      ...persistedSession,
      currentDeckIds: sameDayDeck,
      deckIndex: safeIndex,
      currentTermId: sameDayDeck[safeIndex] ?? null,
      deckCompletedMessage: isCustomDeckActive
        ? persistedSession.deckCompletedMessage ?? null
        : null,
      activeQuiz: null,
      lastSessionDate: todayKey,
      roundEvaluatedIds: Array.isArray(persistedSession.roundEvaluatedIds)
        ? persistedSession.roundEvaluatedIds.filter((id) => validIds.has(id))
        : [],
    };
  }

  // Yeni gün: zamanı gelen tekrarlar ile görülmemiş terimler 2:1 karışır
  const baseDeck = isCustomDeckActive
    ? cleanedDeck
    : orderDeckWithDueFirst(terms, progressMap, todayKey);
  return {
    ...persistedSession,
    currentDeckIds: baseDeck,
    deckIndex: 0,
    currentTermId: baseDeck[0] ?? null,
    deckCompletedMessage: isCustomDeckActive
      ? persistedSession.deckCompletedMessage ?? null
      : null,
    activeQuiz: null,
    lastSessionDate: todayKey,
    roundEvaluatedIds: Array.isArray(persistedSession.roundEvaluatedIds)
      ? persistedSession.roundEvaluatedIds.filter((id) => validIds.has(id))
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
  rng: () => number = Math.random
): EvaluateCardResult {
  const { session, stats, progressMap } = state;
  if (session.activeQuiz || session.deckCompletedMessage) {
    return { next: state, updatedProgress: null, toastMessage: null, openedQuiz: false };
  }

  const currentId =
    session.currentDeckIds[session.deckIndex] ??
    session.currentTermId ??
    session.currentDeckIds[0];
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

  const { nextIndex, completedMessage } = advanceDeckIndex(session, session.deckIndex);
  const nextTermId = session.currentDeckIds[nextIndex] ?? null;

  if (nextRoundIds.length >= ROUND_SIZE) {
    const quiz = buildMiniQuiz(
      nextRoundIds,
      session.currentDeckIds,
      content.questions,
      session.usedQuestionIds,
      rng
    );

    if (quiz) {
      const addedUsed = quiz.items.map((item) => item.question.id);
      return {
        next: {
          progressMap: nextProgressMap,
          stats: nextStats,
          session: {
            ...session,
            deckIndex: nextIndex,
            currentTermId: nextTermId,
            deckCompletedMessage: completedMessage,
            roundEvaluatedIds: [],
            usedQuestionIds: Array.from(new Set([...session.usedQuestionIds, ...addedUsed])),
            activeQuiz: quiz,
          },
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
      action,
    };

    return {
      next: {
        progressMap: nextProgressMap,
        stats: nextStats,
        session: {
          ...session,
          deckIndex: nextIndex,
          currentTermId: nextTermId,
          deckCompletedMessage: completedMessage,
          roundEvaluatedIds: [],
        },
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
    action,
  };

  return {
    next: {
      progressMap: nextProgressMap,
      stats: nextStats,
      session: {
        ...session,
        deckIndex: nextIndex,
        currentTermId: nextTermId,
        deckCompletedMessage: completedMessage,
        roundEvaluatedIds: nextRoundIds,
      },
      undoSnapshot: snapshot,
    },
    updatedProgress,
    toastMessage:
      action === 'repeat'
        ? gainedXp > 0
          ? 'Tekrar listene eklendi · +10 XP'
          : 'Tekrar listene eklendi.'
        : gainedXp > 0
          ? 'Biliyorum olarak işaretlendi · +10 XP'
          : 'Biliyorum olarak işaretlendi.',
    openedQuiz: false,
  };
}

/**
 * Yalnızca normal bir kart değerlendirmesini geri alır;
 * quiz yanıt sayısı, doğruluk, doğrulanmış bilgi ve tekrar takvimine dokunmaz.
 */
export function applyUndo(state: CoreAppState): {
  next: CoreAppState;
  restoredProgress: TermProgress | null;
} {
  const { undoSnapshot, session, stats, progressMap } = state;
  if (!undoSnapshot || session.activeQuiz) {
    return { next: state, restoredProgress: null };
  }

  const restoredProgress: TermProgress = { ...undoSnapshot.previousProgress };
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
  if (!item || item.selectedOptionId) {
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
  if (!quiz) return state;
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

export function applySkipQuiz(state: CoreAppState): CoreAppState {
  return {
    ...state,
    session: {
      ...state.session,
      activeQuiz: null,
      roundEvaluatedIds: [],
      // deckCompletedMessage korunur: 5 kartlık kişisel destede test geçilince tamamlama ekranı açılır
    },
    undoSnapshot: null,
  };
}

export function applyCloseQuizToDeck(state: CoreAppState): CoreAppState {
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
        mode: 'study',
        activeQuiz: null,
        roundEvaluatedIds: [],
      },
      undoSnapshot: null,
    },
    started: true,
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
  canUndo: boolean;
  toast: string | null;
  showToast: (msg: string) => void;
  detailTermId: string | null;
  openDetail: (termId: string) => void;
  closeDetail: () => void;
  evaluateCard: (action: 'know' | 'repeat') => void;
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
  markDeckCardResetKey: number;
}

export function useAppState(content: ValidatedContent): UseAppStateResult {
  const todayKey = getLocalDateKey();
  const [ready, setReady] = useState(false);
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

  const toastTimerRef = useRef<number | null>(null);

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

  useEffect(() => {
    let cancelled = false;
    loadPersistedData().then((persisted) => {
      if (cancelled) return;
      const { progressMap: nextProgress, migratedItems } = migrateLegacyProgressMap(
        persisted.progressMap ?? {},
        todayKey
      );
      for (const item of migratedItems) {
        void saveProgressItem(item);
      }
      const nextStats = persisted.stats ?? createInitialStats();
      const nextSession = restoreSessionState(
        persisted.session,
        nextProgress,
        content.terms,
        todayKey
      );

      setCore({
        progressMap: nextProgress,
        stats: nextStats,
        session: nextSession,
        undoSnapshot: null,
      });
      setReady(true);
    });
    return () => {
      cancelled = true;
    };
  }, [content.terms, todayKey]);

  // IndexedDB kalıcılığı: hazır olduktan sonra durum değişimlerini kaydet
  useEffect(() => {
    if (!ready) return;
    void saveMetaValue('stats', core.stats);
  }, [ready, core.stats]);

  useEffect(() => {
    if (!ready) return;
    void saveMetaValue('session', core.session);
  }, [ready, core.session]);

  const { progressMap, stats, session, undoSnapshot } = core;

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
    setCore((prev) => ({
      ...prev,
      session: { ...prev.session, mode: nextMode },
    }));
    setIsFlipped(false);
  }, []);

  const toggleFlip = useCallback(() => {
    setIsFlipped((prev) => !prev);
  }, []);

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
      const curr = coreRef.current;
      const prev = curr.progressMap[termId] ?? createEmptyProgress(termId);
      const updated: TermProgress = {
        ...prev,
        saved: !prev.saved,
        updatedAt: Date.now(),
      };
      setCore((state) => ({
        ...state,
        progressMap: { ...state.progressMap, [termId]: updated },
      }));
      void saveProgressItem(updated);
      showToast(updated.saved ? 'Destene kaydedildi.' : 'Kayıtlardan çıkarıldı.');
    },
    [showToast]
  );

  const evaluateCard = useCallback(
    (action: 'know' | 'repeat') => {
      const result = applyCardEvaluation(coreRef.current, action, content, todayKey);
      if (!result.updatedProgress) return;

      setCore(result.next);
      void saveProgressItem(result.updatedProgress);
      setIsFlipped(false);
      setMarkDeckCardResetKey((k) => k + 1);
      if (result.toastMessage) {
        showToast(result.toastMessage);
      }
    },
    [content, showToast, todayKey]
  );

  const undo = useCallback(() => {
    const result = applyUndo(coreRef.current);
    if (!result.restoredProgress) return;

    setCore(result.next);
    void saveProgressItem(result.restoredProgress);
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
    showToast('Son değerlendirme geri alındı.');
  }, [showToast]);

  const pickRandom = useCallback(() => {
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

    setCore((prev) => ({
      ...prev,
      session: {
        ...prev.session,
        deckIndex: chosen.idx,
        currentTermId: chosen.term.id,
        deckCompletedMessage: null,
      },
    }));
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
  }, [content.termsById]);

  const openTermInDeck = useCallback(
    (termId: string, preferredMode?: DeckMode) => {
      setDetailTermId(null);
      setIsFlipped(false);
      setMarkDeckCardResetKey((k) => k + 1);

      setCore((prev) => {
        const idx = prev.session.currentDeckIds.indexOf(termId);
        if (idx >= 0 && !prev.session.activeQuiz) {
          return {
            ...prev,
            session: {
              ...prev.session,
              deckIndex: idx,
              currentTermId: termId,
              deckCompletedMessage: null,
              mode: preferredMode ?? prev.session.mode,
            },
          };
        }
        const fullIds = content.terms.map((t) => t.id);
        const fullIdx = Math.max(fullIds.indexOf(termId), 0);
        return {
          ...prev,
          session: {
            ...prev.session,
            currentDeckIds: fullIds,
            deckIndex: fullIdx,
            currentTermId: fullIds[fullIdx] ?? null,
            deckCompletedMessage: null,
            customDeckFilter: null,
            activeQuiz: null,
            mode: preferredMode ?? prev.session.mode,
          },
          undoSnapshot: null,
        };
      });
      setViewState('discover');
    },
    [content.terms]
  );

  const startCustomDeck = useCallback(
    (filter: CustomDeckFilter) => {
      const curr = coreRef.current;
      const ids = content.terms
        .filter((term) => {
          const p = curr.progressMap[term.id];
          if (filter === 'saved') return Boolean(p?.saved);
          if (filter === 'repeat') return p?.selfStatus === 'repeat' || isCardDue(p, todayKey);
          return p?.selfStatus === 'know';
        })
        .map((t) => t.id);

      if (ids.length === 0) {
        showToast('Bu listede henüz terim yok.');
        return;
      }

      setCore((prev) => ({
        ...prev,
        session: {
          ...prev.session,
          currentDeckIds: ids,
          deckIndex: 0,
          currentTermId: ids[0] ?? null,
          deckCompletedMessage: null,
          customDeckFilter: filter,
          mode: 'study',
          roundEvaluatedIds: [],
          activeQuiz: null,
        },
        undoSnapshot: null,
      }));
      setIsFlipped(false);
      setMarkDeckCardResetKey((k) => k + 1);
      setViewState('discover');
    },
    [content.terms, showToast, todayKey]
  );

  const exitCustomDeck = useCallback(() => {
    setCore((prev) => {
      const ordered = orderDeckWithDueFirst(content.terms, prev.progressMap, todayKey);
      return {
        ...prev,
        session: {
          ...prev.session,
          currentDeckIds: ordered,
          deckIndex: 0,
          currentTermId: ordered[0] ?? null,
          deckCompletedMessage: null,
          customDeckFilter: null,
          roundEvaluatedIds: [],
          activeQuiz: null,
        },
        undoSnapshot: null,
      };
    });
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
  }, [content.terms, todayKey]);

  const restartMainDeck = useCallback(() => {
    setCore((prev) => ({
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
    }));
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
  }, []);

  const answerQuiz = useCallback(
    (optionId: string) => {
      const result = applyQuizAnswer(coreRef.current, optionId, todayKey);
      if (!result.updatedProgress) return;
      setCore(result.next);
      void saveProgressItem(result.updatedProgress);
    },
    [todayKey]
  );

  const advanceQuiz = useCallback(() => {
    setCore((prev) => applyQuizAdvance(prev));
  }, []);

  const skipQuiz = useCallback(() => {
    setCore((prev) => applySkipQuiz(prev));
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
    showToast('Sorular geçildi. Yanlış sayılmadı.');
  }, [showToast]);

  const closeQuizToDeck = useCallback(() => {
    setCore((prev) => applyCloseQuizToDeck(prev));
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
  }, []);

  const studyWrongQuizTerms = useCallback(() => {
    const { next } = applyStudyWrongQuizTerms(coreRef.current, content.termsById);
    setCore(next);
    setIsFlipped(false);
    setMarkDeckCardResetKey((k) => k + 1);
    setViewState('discover');
  }, [content.termsById]);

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
      if (p.selfStatus === 'repeat' || isCardDue(p, todayKey)) repeatCount += 1;
      if (p.selfStatus === 'know') knownCount += 1;
      if (isCardDue(p, todayKey)) dueCount += 1;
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
    canUndo: Boolean(undoSnapshot && !session.activeQuiz),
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
    markDeckCardResetKey,
  };
}
