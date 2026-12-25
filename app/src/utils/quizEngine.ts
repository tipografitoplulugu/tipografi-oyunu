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
  rng: () => number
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

  return null;
}

function pickByTiers<T extends QuizQuestion>(
  pool: readonly T[],
  tiers: readonly Set<string>[],
  excludeTermIds: Set<string>,
  usedSet: Set<string>,
  rng: () => number
): T | null {
  for (const tier of tiers) {
    const tierCandidates = pool.filter((q) => tier.has(q.termId) && !excludeTermIds.has(q.termId));
    const picked = pickFromTier(tierCandidates, usedSet, rng);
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

  const selectPair = (usedSet: Set<string>): Array<ConceptQuestion | VisualQuestion> => {
    const q1 =
      pickByTiers(conceptPool, tiers, new Set(), usedSet, rng) ??
      pickByTiers(visualPool, tiers, new Set(), usedSet, rng);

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

    // Slot 1 tur dışından seçilmediyse zaten garanti; q1 turdan yoksa q2'yi turdan zorlamayı dene
    const result: Array<ConceptQuestion | VisualQuestion> = [];
    if (q1) result.push(q1);
    if (q2 && (!q1 || q2.id !== q1.id)) result.push(q2);
    return result;
  };

  let usedReset = false;
  let picked = selectPair(new Set(usedQuestionIds));
  if (picked.length === 0 && usedQuestionIds.length > 0) {
    usedReset = true;
    picked = selectPair(new Set());
  } else if (
    picked.length === 1 &&
    usedQuestionIds.length > 0 &&
    conceptPool.length + visualPool.length > 1
  ) {
    const fresh = selectPair(new Set());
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
