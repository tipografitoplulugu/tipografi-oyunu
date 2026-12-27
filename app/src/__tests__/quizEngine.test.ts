import { describe, expect, it } from 'vitest';
import { loadAppContent, validateContent } from '../data/contentLoader';
import rawQuestions from '../data/questions.json';
import rawTerms from '../data/terms.json';
import type { QuestionPool, TermDataset } from '../types';
import { buildMiniQuiz } from '../utils/quizEngine';

describe('quizEngine', () => {
  const manualOnlyContent = validateContent(
    rawTerms as unknown as TermDataset,
    rawQuestions as unknown as QuestionPool
  );

  it('Harf Döşemesi sorusu metindeki tüm karakterlerin aralığını sorar', () => {
    const ids = ['harf-dosemesi'];
    const quiz = buildMiniQuiz(ids, ids, loadAppContent().questions, [], () => 0);
    const question = quiz?.items[0]?.question;
    if (question?.kind !== 'concept') throw new Error('Harf Döşemesi sorusu bulunamadı');

    expect(question.prompt).toBe(
      'Bir metinde tüm karakterlerin aralığını eşit miktarda artırmak veya azaltmak için hangi ayar değiştirilir?'
    );
    const answer = question.options.find((option) => option.id === question.correctOptionId);
    expect(answer?.label).toBe('Harf Döşemesi');
  });

  it('tek kullanılabilir görsel soruyu aynı terimin kavram sorusuyla engellemez', () => {
    const round = ['uyumlama', 'govde', 'oda', 'kase', 'aciklik'];
    const quiz = buildMiniQuiz(round, round, manualOnlyContent.questions, [], () => 0.99);
    expect(quiz?.items.map((item) => item.question.kind)).toEqual(['concept', 'visual']);
    expect(quiz!.items[0].question.termId).not.toBe('uyumlama');
    expect(quiz!.items[1].question.termId).toBe('uyumlama');
  });

  it('turdaki farklı iki terimden 1 kavram ve 1 görsel soru üretir', () => {
    const round = ['uyumlama', 'harf-dosemesi', 'satirlama', 'degisken-yazitipi', 'x-yuksekligi'];
    const allIds = manualOnlyContent.terms.map((t) => t.id);

    const quiz = buildMiniQuiz(
      round,
      allIds,
      manualOnlyContent.questions,
      [],
      () => 0.2,
      { seenTermIds: round, dueSeenTermIds: [] }
    );
    expect(quiz).not.toBeNull();
    expect(quiz!.items).toHaveLength(2);
    expect(quiz!.items[0].question.kind).toBe('concept');
    expect(quiz!.items[1].question.kind).toBe('visual');
    expect(quiz!.items[0].question.termId).not.toBe(quiz!.items[1].question.termId);
    expect(round).toContain(quiz!.items[0].question.termId);
    expect(round).toContain(quiz!.items[1].question.termId);
  });

  it('soru içeriği olmayan küçük kişisel destede sonsuz döngüye girmeden null döner', () => {
    const quiz = buildMiniQuiz(
      ['vernakuler-tipografi', 'yazi-numunesi'],
      ['vernakuler-tipografi', 'yazi-numunesi'],
      manualOnlyContent.questions,
      []
    );
    expect(quiz).toBeNull();
  });

  it('96 kartı korur ve Yazı dışındaki her terime kavram sorusu sağlar (K3)', () => {
    const merged = loadAppContent();
    const conceptTermIds = new Set(merged.questions.concept.map((q) => q.termId));

    expect(merged.terms).toHaveLength(96);
    expect(merged.terms.filter((t) => !conceptTermIds.has(t.id)).map((t) => t.id)).toEqual(['yazi']);

    // Elle yazılmış kavram soruları öncelikli ve silinmemiş olmalı
    const manualConceptIds = new Set(rawQuestions.concept.map((q) => q.id));
    for (const id of manualConceptIds) {
      expect(merged.questions.concept.some((q) => q.id === id)).toBe(true);
    }

    // Üretilmiş sorularda çeldiriciler aynı kategoriden gelmeli ve terim adı maskelenmeli
    const generated = merged.questions.concept.filter((q) => q.isGenerated);
    expect(generated.length).toBeGreaterThan(0);
    for (const q of generated) {
      const term = merged.termsById[q.termId];
      expect(term).toBeDefined();
      expect(q.options).toHaveLength(4);
      expect(q.prompt).not.toContain(term.name);
      for (const opt of q.options) {
        if (opt.id !== q.correctOptionId) {
          const distractor = merged.terms.find((t) => t.name === opt.label);
          expect(distractor, `Distractor not found for ${q.id}: ${opt.label}`).toBeDefined();
          expect(distractor?.category).toBe(term.category);
        }
      }
    }
  });

  it('50 denemede hiç görülmemiş terim sormaz ve en az 1 soruyu son 5 karttan seçer', () => {
    const merged = loadAppContent();
    const allIds = merged.terms.map((t) => t.id);
    const seen = allIds.slice(0, 12);
    const due = [seen[1], seen[2]];
    const round = seen.slice(7, 12);
    const seenSet = new Set(seen);

    let seed = 42;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 50; i += 1) {
      const quiz = buildMiniQuiz(round, allIds, merged.questions, [], rng, {
        seenTermIds: seen,
        dueSeenTermIds: due,
      });
      expect(quiz).not.toBeNull();
      expect(quiz!.items.length).toBeGreaterThanOrEqual(1);
      for (const item of quiz!.items) {
        expect(seenSet.has(item.question.termId), `Leaked unseen term ${item.question.termId}`).toBe(true);
      }
      expect(
        quiz!.items.some((item) => round.includes(item.question.termId)),
        'At least one question must come from the current round'
      ).toBe(true);
    }
  });

  it('kullanılmış soru havuzu tükenince usedQuestionIdsReset true döner', () => {
    const merged = loadAppContent();
    const round = ['uyumlama', 'harf-dosemesi', 'satirlama', 'degisken-yazitipi', 'x-yuksekligi'];
    const allIds = merged.terms.map((t) => t.id);
    const eligibleUsed = [
      ...merged.questions.concept.filter((q) => round.includes(q.termId)).map((q) => q.id),
      ...merged.questions.visual.filter((q) => round.includes(q.termId)).map((q) => q.id),
    ];

    const quiz = buildMiniQuiz(round, allIds, merged.questions, eligibleUsed, () => 0.3, {
      seenTermIds: round,
      dueSeenTermIds: [],
    });

    expect(quiz).not.toBeNull();
    expect(quiz!.usedQuestionIdsReset).toBe(true);
    expect(quiz!.items).toHaveLength(2);
  });

  it('#2 turdaki tüm sorular kullanılmış olsa bile en az bir soru turdaki terimlerden gelir', () => {
    const merged = loadAppContent();
    const allIds = merged.terms.map((t) => t.id);
    const otherSeen = allIds.slice(0, 10);
    const round = allIds.slice(10, 15);
    const seen = [...otherSeen, ...round];
    const usedRoundQuestionIds = [
      ...merged.questions.concept.filter((q) => round.includes(q.termId)).map((q) => q.id),
      ...merged.questions.visual.filter((q) => round.includes(q.termId)).map((q) => q.id),
    ];
    expect(usedRoundQuestionIds.length).toBeGreaterThanOrEqual(5);

    let seed = 7;
    const rng = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };

    for (let i = 0; i < 60; i += 1) {
      const quiz = buildMiniQuiz(round, allIds, merged.questions, usedRoundQuestionIds, rng, {
        seenTermIds: seen,
        dueSeenTermIds: otherSeen.slice(0, 3),
      });
      expect(quiz).not.toBeNull();
      expect(
        quiz!.items.some((item) => round.includes(item.question.termId)),
        `Deneme ${i}: tur dışından sorular geldi: ${quiz!.items.map((x) => x.question.termId).join(', ')}`
      ).toBe(true);
    }
  });
});
