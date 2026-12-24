import type {
  ActiveQuizItem,
  ActiveQuizState,
  ConceptQuestion,
  QuestionPool,
  QuizQuestion,
  VisualQuestion,
} from '../types';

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

function pickBestCandidate<T extends QuizQuestion>(
  pool: readonly T[],
  preferredTermIds: Set<string>,
  excludeTermIds: Set<string>,
  usedQuestionIds: Set<string>,
  allowFallbackOutsideRound: boolean,
  rng: () => number
): T | null {
  const unused = (list: T[]) => list.filter((q) => !usedQuestionIds.has(q.id));

  // 1) Turdaki farklı terimlerden daha önce sorulmamış olan
  const inRoundDiff = pool.filter(
    (q) => preferredTermIds.has(q.termId) && !excludeTermIds.has(q.termId)
  );
  const inRoundDiffUnused = unused(inRoundDiff);
  if (inRoundDiffUnused.length > 0) return shuffle(inRoundDiffUnused, rng)[0];
  if (inRoundDiff.length > 0) return shuffle(inRoundDiff, rng)[0];

  if (!allowFallbackOutsideRound) return null;

  // 2) Tüm havuzdan farklı terimlerden daha önce sorulmamış olan
  const outsideDiff = pool.filter((q) => !excludeTermIds.has(q.termId));
  const outsideDiffUnused = unused(outsideDiff);
  if (outsideDiffUnused.length > 0) return shuffle(outsideDiffUnused, rng)[0];
  if (outsideDiff.length > 0) return shuffle(outsideDiff, rng)[0];

  return null;
}

/**
 * 5 farklı kartın ardından gelen 2 soruluk "Kendini sına" oturumunu üretir.
 * - 1. soru: 4 seçenekli kavram sorusu
 * - 2. soru: Görsel karşılaştırma sorusu
 * Mümkün olduğunda iki soru da o turda görülen ve birbirinden farklı terimlerden seçilir.
 * Küçük kişisel destelerde uygun soru kalmazsa null döner (sonsuz döngü olmaz).
 */
export function buildMiniQuiz(
  roundTermIds: readonly string[],
  allowedTermIds: readonly string[],
  questions: QuestionPool,
  usedQuestionIds: readonly string[],
  rng: () => number = Math.random
): ActiveQuizState | null {
  const roundSet = new Set(roundTermIds);
  const allowedSet = new Set(allowedTermIds);
  const usedSet = new Set(usedQuestionIds);

  const conceptPool = questions.concept.filter((q) => allowedSet.has(q.termId));
  const visualPool = questions.visual.filter((q) => allowedSet.has(q.termId));

  // Küçük kişisel destede önce turdaki terimlerden, olmazsa izinli desteden seç
  let q1: ConceptQuestion | null = pickBestCandidate(
    conceptPool,
    roundSet,
    new Set(),
    usedSet,
    false,
    rng
  );
  if (!q1) {
    q1 = pickBestCandidate(conceptPool, roundSet, new Set(), usedSet, true, rng);
  }

  const excludeForQ2 = new Set<string>(q1 ? [q1.termId] : []);
  let q2: VisualQuestion | null = pickBestCandidate(
    visualPool,
    roundSet,
    excludeForQ2,
    usedSet,
    false,
    rng
  );
  if (!q2) {
    q2 = pickBestCandidate(visualPool, roundSet, excludeForQ2, usedSet, true, rng);
  }

  // Eğer q1 seçilince aynı terim yüzünden q2 bulunamadıysa, ters sırayla dene
  if (!q2 && visualPool.length > 0) {
    q2 = pickBestCandidate(visualPool, roundSet, new Set(), usedSet, true, rng);
  }

  const items: ActiveQuizItem[] = [];
  if (q1) items.push({ question: shuffleQuestionOptions(q1, rng) });
  if (q2 && (!q1 || q2.id !== q1.id)) {
    items.push({ question: shuffleQuestionOptions(q2, rng) });
  }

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
  };
}
