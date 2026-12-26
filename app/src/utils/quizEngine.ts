import type {
  ActiveQuizItem,
  ActiveQuizState,
  ConceptQuestion,
  QuestionPool,
  QuizQuestion,
  VisualQuestion,
} from '../types';

export interface QuizSelectionContext {
  seenTermIds: readonly string[];
  dueSeenTermIds?: readonly string[];
}

export function hasValidOptions(question: QuizQuestion): boolean {
  const { options, correctOptionId } = question;
  if (!Array.isArray(options) || options.length !== (question.kind === 'concept' ? 4 : 2)) {
    return false;
  }
  const ids = new Set<string>();
  for (const option of options) {
    if (typeof option?.id !== 'string' || !option.id || ids.has(option.id)) return false;
    ids.add(option.id);
  }
  return ids.has(correctOptionId);
}

// Kaydedilen soru ve seçenek sırası, içerik sürümü değişse de aynen kullanılmalı.
export function isResumableQuiz(quiz: ActiveQuizState | null): quiz is ActiveQuizState {
  if (!quiz || quiz.completed || !Array.isArray(quiz.items) ||
      !Number.isInteger(quiz.currentIndex) || !quiz.items[quiz.currentIndex]) return false;
  return quiz.items.every((item) => {
    const q = item?.question;
    if (!q || typeof q.prompt !== 'string' || typeof q.explanation !== 'string' ||
        typeof q.termId !== 'string' || !hasValidOptions(q)) return false;
    if (q.kind === 'concept') return q.options.every((opt) => typeof opt.label === 'string');
    return q.kind === 'visual' && typeof q.referenceText === 'string' &&
      (!q.referenceLines || (Array.isArray(q.referenceLines) &&
        q.referenceLines.every((line) => typeof line === 'string'))) &&
      q.options.every((opt) => typeof opt.variant === 'string');
  });
}

export function shuffle<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function shuffleQuestionOptions(q: QuizQuestion, rng: () => number): QuizQuestion {
  if (q.kind === 'concept') {
    const shuffled = shuffle(q.options, rng);
    return { ...q, options: shuffled };
  }
  const [a, b] = shuffle(q.options, rng) as [VisualQuestion['options'][0], VisualQuestion['options'][1]];
  return { ...q, options: [a, b] };
}

function pickFromTier<T extends QuizQuestion>(
  candidates: readonly T[],
  usedSet: Set<string>,
  rng: () => number,
  allowUsed = false
): { question: T; usedReset: boolean } | null {
  if (candidates.length === 0) return null;

  const isManual = (q: T) => q.kind !== 'concept' || !q.isGenerated;
  const manual = candidates.filter(isManual);
  const generated = candidates.filter((q) => !isManual(q));

  const manualUnused = manual.filter((q) => !usedSet.has(q.id));
  if (manualUnused.length > 0) {
    return { question: shuffle(manualUnused, rng)[0], usedReset: false };
  }
  const generatedUnused = generated.filter((q) => !usedSet.has(q.id));
  if (generatedUnused.length > 0) {
    return { question: shuffle(generatedUnused, rng)[0], usedReset: false };
  }

  if (allowUsed) {
    if (manual.length > 0) {
      return { question: shuffle(manual, rng)[0], usedReset: true };
    }
    if (generated.length > 0) {
      return { question: shuffle(generated, rng)[0], usedReset: true };
    }
  }

  return null;
}

function pickByTiers<T extends QuizQuestion>(
  pool: readonly T[],
  tiers: readonly Set<string>[],
  excludeTermIds: Set<string>,
  usedSet: Set<string>,
  rng: () => number,
  allowUsed = false
): T | null {
  for (const tier of tiers) {
    const tierCandidates = pool.filter((q) => tier.has(q.termId) && !excludeTermIds.has(q.termId));
    const picked = pickFromTier(tierCandidates, usedSet, rng, allowUsed);
    if (picked) return picked.question;
  }
  return null;
}

/**
 * 5 farklı kartın ardından gelen 2 soruluk "Kendini sına" oturumunu üretir (K3):
 * - Görülmemiş terimlerden ASLA soru seçmez.
 * - Öncelik sırası: turdaki terimler -> zamanı gelmiş görülmüş terimler -> diğer görülmüş terimler.
 * - Her kademede elle yazılmış sorular üretilmiş sorulara göre önceliklidir.
 * - Kullanılmış soru havuzu tükenince havuzu sıfırlar (`usedQuestionIdsReset: true`).
 */
export function buildMiniQuiz(
  roundTermIds: readonly string[],
  allowedTermIds: readonly string[],
  questions: QuestionPool,
  usedQuestionIds: readonly string[],
  rng: () => number = Math.random,
  context?: QuizSelectionContext
): ActiveQuizState | null {
  const roundSet = new Set(roundTermIds);
  const allowedSet = new Set(allowedTermIds);
  const dueSet = new Set(context?.dueSeenTermIds ?? []);
  const seenSet = new Set<string>([...(context?.seenTermIds ?? []), ...roundTermIds]);

  // Görülmemiş terimleri kesin olarak dışla
  const eligibleIds = new Set<string>();
  for (const id of allowedSet) {
    if (seenSet.has(id)) {
      eligibleIds.add(id);
    }
  }

  const dueOnlySet = new Set<string>();
  const otherSeenSet = new Set<string>();
  for (const id of eligibleIds) {
    if (roundSet.has(id)) continue;
    if (dueSet.has(id)) dueOnlySet.add(id);
    else otherSeenSet.add(id);
  }

  const tiers = [roundSet, dueOnlySet, otherSeenSet];
  const conceptPool = questions.concept.filter((q) => eligibleIds.has(q.termId));
  const visualPool = questions.visual.filter((q) => eligibleIds.has(q.termId));

  if (conceptPool.length === 0 && visualPool.length === 0) {
    return null;
  }

  const selectPair = (usedSet: Set<string>): {
    pair: Array<ConceptQuestion | VisualQuestion>;
    reusedRoundQuestion: boolean;
  } => {
    const emptyExclude = new Set<string>();
    const roundOnlyTiers = [roundSet];
    const fallbackTiers = [dueOnlySet, otherSeenSet];

    // Tek görsel terimi kavram sorusuna ayırırsak iki farklı tür seçemeyiz.
    const visualTerms = new Set(visualPool.filter((q) => !usedSet.has(q.id)).map((q) => q.termId));
    const reserveVisual = visualTerms.size === 1 ? visualTerms : emptyExclude;
    let reusedRoundQuestion = false;
    let q1 =
      pickByTiers(conceptPool, roundOnlyTiers, reserveVisual, usedSet, rng) ??
      pickByTiers(conceptPool, roundOnlyTiers, emptyExclude, usedSet, rng) ??
      pickByTiers(visualPool, roundOnlyTiers, emptyExclude, usedSet, rng);

    // Turdaki tüm sorular kullanılmışsa önce turdaki kullanılmış soruyu tercih et
    if (!q1) {
      q1 =
        pickByTiers(conceptPool, roundOnlyTiers, emptyExclude, usedSet, rng, true) ??
        pickByTiers(visualPool, roundOnlyTiers, emptyExclude, usedSet, rng, true);
      if (q1) reusedRoundQuestion = true;
    }

    // Ancak turda hiç soru yoksa diğer görülmüş kademelere in
    if (!q1) {
      q1 =
        pickByTiers(conceptPool, fallbackTiers, emptyExclude, usedSet, rng) ??
        pickByTiers(visualPool, fallbackTiers, emptyExclude, usedSet, rng);
    }

    const excludeForQ2 = new Set<string>(q1 ? [q1.termId] : []);
    let q2: ConceptQuestion | VisualQuestion | null = null;
    if (q1?.kind === 'concept') {
      q2 =
        pickByTiers(visualPool, tiers, excludeForQ2, usedSet, rng) ??
        pickByTiers(conceptPool, tiers, excludeForQ2, usedSet, rng);
    } else if (q1?.kind === 'visual') {
      q2 =
        pickByTiers(conceptPool, tiers, excludeForQ2, usedSet, rng) ??
        pickByTiers(visualPool, tiers, excludeForQ2, usedSet, rng);
    }

    const pair: Array<ConceptQuestion | VisualQuestion> = [];
    if (q1) pair.push(q1);
    if (q2 && (!q1 || q2.id !== q1.id)) pair.push(q2);
    return { pair, reusedRoundQuestion };
  };

  let usedReset = false;
  let selection = selectPair(new Set(usedQuestionIds));
  let picked = selection.pair;
  if (selection.reusedRoundQuestion && usedQuestionIds.length > 0) {
    // Turdaki tüm sorular kullanılmış olduğundan yeniden seçildi
    const hasUnusedInOtherTiers =
      conceptPool.some((q) => !roundSet.has(q.termId) && !usedQuestionIds.includes(q.id)) ||
      visualPool.some((q) => !roundSet.has(q.termId) && !usedQuestionIds.includes(q.id));
    if (!hasUnusedInOtherTiers) {
      usedReset = true;
    }
  }
  if (picked.length === 0 && usedQuestionIds.length > 0) {
    usedReset = true;
    picked = selectPair(new Set()).pair;
  } else if (
    picked.length === 1 &&
    usedQuestionIds.length > 0 &&
    conceptPool.length + visualPool.length > 1
  ) {
    const fresh = selectPair(new Set()).pair;
    if (fresh.length > picked.length) {
      usedReset = true;
      picked = fresh;
    }
  }

  const items: ActiveQuizItem[] = picked.map((q) => ({ question: shuffleQuestionOptions(q, rng) }));
  if (items.length === 0) {
    return null;
  }

  return {
    id: `quiz-${Date.now()}-${Math.floor(rng() * 10000)}`,
    items,
    currentIndex: 0,
    completed: false,
    skipped: false,
    createdAt: Date.now(),
    usedQuestionIdsReset: usedReset || undefined,
  };
}
