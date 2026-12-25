import rawGeneratedQuestions from './generated-questions.json';
import rawQuestions from './questions.json';
import rawTerms from './terms.json';
import type {
  ConceptQuestion,
  ContentValidationReport,
  QuestionPool,
  Term,
  TermDataset,
  ValidatedContent,
  VisualQuestion,
} from '../types';

export function validateContent(
  dataset: TermDataset,
  questions: QuestionPool
): ValidatedContent {
  const report: ContentValidationReport = {
    duplicateTermIds: [],
    brokenRelatedLinks: [],
    invalidQuestions: [],
  };

  const seenIds = new Set<string>();
  const uniqueTerms: Term[] = [];
  for (const term of dataset.terms) {
    if (!term.id || typeof term.id !== 'string') {
      continue;
    }
    if (seenIds.has(term.id)) {
      report.duplicateTermIds.push(term.id);
      continue;
    }
    seenIds.add(term.id);
    uniqueTerms.push({ ...term, related: Array.isArray(term.related) ? [...term.related] : [] });
  }

  const termsById: Record<string, Term> = {};
  for (const term of uniqueTerms) {
    termsById[term.id] = term;
  }

  const validTerms: Term[] = uniqueTerms.map((term) => {
    const cleanRelated: string[] = [];
    for (const targetId of term.related) {
      if (targetId === term.id || !termsById[targetId]) {
        report.brokenRelatedLinks.push({ termId: term.id, targetId });
      } else if (!cleanRelated.includes(targetId)) {
        cleanRelated.push(targetId);
      }
    }
    const clean = { ...term, related: cleanRelated };
    termsById[term.id] = clean;
    return clean;
  });

  const seenQuestionIds = new Set<string>();

  const validConcept: ConceptQuestion[] = [];
  for (const q of questions.concept ?? []) {
    if (!q.id || seenQuestionIds.has(q.id)) {
      report.invalidQuestions.push({ questionId: q.id || '(boş)', reason: 'yinelenen-id' });
      continue;
    }
    if (!termsById[q.termId]) {
      report.invalidQuestions.push({ questionId: q.id, reason: 'eksik-terim' });
      continue;
    }
    if (!Array.isArray(q.options) || q.options.length !== 4) {
      report.invalidQuestions.push({ questionId: q.id, reason: 'secenek-sayisi' });
      continue;
    }
    const matches = q.options.filter((opt) => opt.id === q.correctOptionId);
    if (matches.length !== 1) {
      report.invalidQuestions.push({ questionId: q.id, reason: 'gecersiz-dogru-cevap' });
      continue;
    }
    seenQuestionIds.add(q.id);
    validConcept.push(q);
  }

  const validVisual: VisualQuestion[] = [];
  for (const q of questions.visual ?? []) {
    if (!q.id || seenQuestionIds.has(q.id)) {
      report.invalidQuestions.push({ questionId: q.id || '(boş)', reason: 'yinelenen-id' });
      continue;
    }
    if (!termsById[q.termId]) {
      report.invalidQuestions.push({ questionId: q.id, reason: 'eksik-terim' });
      continue;
    }
    if (!Array.isArray(q.options) || q.options.length !== 2) {
      report.invalidQuestions.push({ questionId: q.id, reason: 'gorsel-secenek-sayisi' });
      continue;
    }
    const matches = q.options.filter((opt) => opt.id === q.correctOptionId);
    if (matches.length !== 1) {
      report.invalidQuestions.push({ questionId: q.id, reason: 'gecersiz-dogru-cevap' });
      continue;
    }
    seenQuestionIds.add(q.id);
    validVisual.push(q);
  }

  return {
    meta: dataset.meta,
    terms: validTerms,
    termsById,
    questions: {
      concept: validConcept,
      visual: validVisual,
    },
    report,
  };
}

export function mergeQuestionPools(
  manual: QuestionPool,
  generated?: Partial<QuestionPool>
): QuestionPool {
  const manualConcept = manual.concept ?? [];
  const manualConceptIds = new Set(manualConcept.map((q) => q.id));
  const generatedConcept = (generated?.concept ?? []).filter((q) => !manualConceptIds.has(q.id));
  return {
    concept: [...manualConcept, ...generatedConcept],
    visual: [...(manual.visual ?? []), ...(generated?.visual ?? [])],
  };
}

let cachedContent: ValidatedContent | null = null;

/**
 * Uygulamanın tek içerik giriş noktası.
 * Sözlük verisi kökteki sozluk.md dosyasından `npm run sync-sozluk` ile terms.json ve generated-questions.json'a aktarılır.
 */
export function loadAppContent(): ValidatedContent {
  if (!cachedContent) {
    const mergedPool = mergeQuestionPools(
      rawQuestions as unknown as QuestionPool,
      rawGeneratedQuestions as unknown as Partial<QuestionPool>
    );
    cachedContent = validateContent(rawTerms as unknown as TermDataset, mergedPool);
    if (
      import.meta.env.DEV &&
      (cachedContent.report.duplicateTermIds.length > 0 ||
        cachedContent.report.brokenRelatedLinks.length > 0 ||
        cachedContent.report.invalidQuestions.length > 0)
    ) {
      console.warn('İçerik doğrulama uyarıları:', cachedContent.report);
    }
  }
  return cachedContent;
}
