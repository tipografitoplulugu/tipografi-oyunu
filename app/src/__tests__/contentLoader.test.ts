import { describe, expect, it } from 'vitest';
import { validateContent } from '../data/contentLoader';
import rawQuestions from '../data/questions.json';
import rawTerms from '../data/terms.json';
import type { QuestionPool, TermDataset } from '../types';

describe('contentLoader & validateContent', () => {
  it('doğru yanıt tek olsa bile yinelenen seçenek kimliklerini reddeder', () => {
    const pool = structuredClone(rawQuestions) as unknown as QuestionPool;
    const q = pool.concept[0];
    q.options[2].id = q.options[1].id;
    const result = validateContent(rawTerms as unknown as TermDataset, pool);
    expect(result.report.invalidQuestions.map((item) => item.questionId)).toEqual([q.id]);
  });

  it('sozluk.md kaynaklı 96 terimde yinelenen ID, kırık ilişki veya geçersiz soru yok', () => {
    const validated = validateContent(
      rawTerms as unknown as TermDataset,
      rawQuestions as unknown as QuestionPool
    );

    expect(validated.meta.isDemo).toBe(false);
    expect(validated.terms).toHaveLength(96);
    expect(validated.terms[0].id).toBe('uyumlama');
    expect(validated.report.duplicateTermIds).toEqual([]);
    expect(validated.report.brokenRelatedLinks).toEqual([]);
    expect(validated.report.invalidQuestions).toEqual([]);
  });

  it('yinelenen terim kimliğini, kırık related bağlantısını ve geçersiz soruyu yakalar', () => {
    const dataset: TermDataset = {
      meta: { isDemo: true, version: '1', title: 'Test' },
      terms: [
        {
          id: 't1',
          name: 'Bir',
          en: 'One',
          category: 'Dizgi',
          card: 'k',
          definition: 'd',
          note: 'n',
          sample: 'A',
          interaction: { type: 'static' },
          related: ['t2', 'olmayan-terim', 't1'],
        },
        {
          id: 't1',
          name: 'Yinelenen',
          en: 'Dup',
          category: 'Dizgi',
          card: 'k',
          definition: 'd',
          note: 'n',
          sample: 'B',
          interaction: { type: 'static' },
          related: [],
        },
        {
          id: 't2',
          name: 'İki',
          en: 'Two',
          category: 'Anatomi',
          card: 'k',
          definition: 'd',
          note: 'n',
          sample: 'İ',
          interaction: { type: 'static' },
          related: [],
        },
      ],
    };

    const questions: QuestionPool = {
      concept: [
        {
          id: 'q-bad',
          kind: 'concept',
          termId: 't1',
          prompt: 'Soru',
          options: [
            { id: 'a', label: 'A' },
            { id: 'b', label: 'B' },
            { id: 'c', label: 'C' },
            { id: 'd', label: 'D' },
          ],
          correctOptionId: 'z',
          explanation: 'e',
        },
      ],
      visual: [
        {
          id: 'q-miss',
          kind: 'visual',
          termId: 'yok',
          prompt: 'Soru',
          referenceText: 'AV',
          options: [
            { id: 'v1', variant: 'kerning-av' },
            { id: 'v2', variant: 'tracking-all' },
          ],
          correctOptionId: 'v1',
          explanation: 'e',
          highlightLabel: 'h',
          highlightType: 'pair-gap',
        },
      ],
    };

    const validated = validateContent(dataset, questions);
    expect(validated.terms.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(validated.report.duplicateTermIds).toEqual(['t1']);
    expect(validated.report.brokenRelatedLinks).toEqual([
      { termId: 't1', targetId: 'olmayan-terim' },
      { termId: 't1', targetId: 't1' },
    ]);
    expect(validated.termsById.t1.related).toEqual(['t2']);
    expect(validated.questions.concept).toEqual([]);
    expect(validated.questions.visual).toEqual([]);
    expect(validated.report.invalidQuestions.length).toBe(2);
  });
});
