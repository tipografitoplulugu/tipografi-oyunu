import { describe, expect, it } from 'vitest';
import { validateContent } from '../data/contentLoader';
import rawQuestions from '../data/questions.json';
import rawTerms from '../data/terms.json';
import type { QuestionPool, TermDataset } from '../types';
import { buildMiniQuiz } from '../utils/quizEngine';

describe('quizEngine', () => {
  const content = validateContent(
    rawTerms as unknown as TermDataset,
    rawQuestions as unknown as QuestionPool
  );

  it('turdaki farklı iki terimden 1 kavram ve 1 görsel soru üretir', () => {
    const round = ['uyumlama', 'harf-dosemesi', 'satirlama', 'degisken-yazitipi', 'x-yuksekligi'];
    const allIds = content.terms.map((t) => t.id);

    const quiz = buildMiniQuiz(round, allIds, content.questions, [], () => 0.2);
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
      content.questions,
      []
    );
    expect(quiz).toBeNull();
  });
});
