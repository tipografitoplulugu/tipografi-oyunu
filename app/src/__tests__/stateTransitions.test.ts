import { describe, expect, it } from 'vitest';
import { validateContent } from '../data/contentLoader';
import rawQuestions from '../data/questions.json';
import rawTerms from '../data/terms.json';
import {
  applyCardEvaluation,
  applyCloseQuizToDeck,
  applyQuizAdvance,
  applyQuizAnswer,
  applySkipQuiz,
  applyStudyWrongQuizTerms,
  applyUndo,
  createInitialSession,
  createInitialStats,
  restoreSessionState,
  type CoreAppState,
} from '../state/useAppState';
import type { QuestionPool, SessionState, TermDataset } from '../types';
import { applyQuizOutcome, createEmptyProgress } from '../utils/srs';

const content = validateContent(
  rawTerms as unknown as TermDataset,
  rawQuestions as unknown as QuestionPool
);

function makeInitialCore(today = '2026-12-23'): CoreAppState {
  return {
    progressMap: {},
    stats: createInitialStats(),
    session: createInitialSession(content.terms, today),
    undoSnapshot: null,
  };
}

function makeFiveCardCustomDeck(today = '2026-12-23'): CoreAppState {
  const fiveIds = content.terms.slice(0, 5).map((t) => t.id);
  return {
    progressMap: {},
    stats: createInitialStats(),
    session: {
      currentDeckIds: fiveIds,
      deckIndex: 0,
      currentTermId: fiveIds[0],
      deckCompletedMessage: null,
      customDeckFilter: 'saved',
      mode: 'study',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: today,
      sessionInitialized: true,
    },
    undoSnapshot: null,
  };
}

describe('Mini test sonrası Geri al istatistik bütünlüğü (Hata 2)', () => {
  it('mini testten sonra bir kart değerlendirip geri alınca test istatistikleri ve doğrulanmış kayıtlar bozulmaz', () => {
    const today = '2026-12-23';
    let state = makeInitialCore(today);

    // 5 farklı kart değerlendir -> mini test açılır ve undoSnapshot sıfırlanır
    for (let i = 0; i < 5; i += 1) {
      const res = applyCardEvaluation(state, 'know', content, today, 1000 + i, () => 0.1);
      state = res.next;
    }

    expect(state.session.activeQuiz).not.toBeNull();
    expect(state.undoSnapshot).toBeNull();

    // 1. soruyu doğru, 2. soruyu yanlış yanıtla
    const q1 = state.session.activeQuiz!.items[0].question;
    state = applyQuizAnswer(state, q1.correctOptionId, today, 2000).next;
    state = applyQuizAdvance(state);

    const q2 = state.session.activeQuiz!.items[1].question;
    const wrongOpt = q2.options.find((o) => o.id !== q2.correctOptionId)!;
    state = applyQuizAnswer(state, wrongOpt.id, today, 2001).next;
    state = applyQuizAdvance(state);

    expect(state.session.activeQuiz!.completed).toBe(true);
    expect(state.stats.quizAnsweredCount).toBe(2);
    expect(state.stats.quizCorrectCount).toBe(1);

    const verifiedNextReview = state.progressMap[q1.termId].nextReviewDate;
    const wrongNextReview = state.progressMap[q2.termId].nextReviewDate;
    expect(state.progressMap[q1.termId].isVerifiedMastered).toBe(true);
    expect(state.progressMap[q2.termId].isVerifiedMastered).toBe(false);
    expect(verifiedNextReview).toBeDefined();
    expect(wrongNextReview).toBe(today);

    // Desteye dön: test öncesi geri alma kaydı kullanılamaz
    state = applyCloseQuizToDeck(state);
    expect(state.undoSnapshot).toBeNull();
    const xpAfterQuiz = state.stats.xp;
    const dailyCountAfterQuiz = state.stats.dailyEvaluatedByDate[today].length;
    const cardBeforeEval = state.session.currentTermId;

    // 6. normal kartı değerlendir ve geri al
    const eval6 = applyCardEvaluation(state, 'repeat', content, today, 3000, () => 0.1);
    state = eval6.next;
    expect(state.stats.xp).toBe(xpAfterQuiz + 10);
    expect(state.stats.dailyEvaluatedByDate[today].length).toBe(dailyCountAfterQuiz + 1);
    expect(state.undoSnapshot).not.toBeNull();

    state = applyUndo(state).next;

    // 6. kartın XP, günlük sayaç ve konumu geri alınır
    expect(state.stats.xp).toBe(xpAfterQuiz);
    expect(state.stats.dailyEvaluatedByDate[today].length).toBe(dailyCountAfterQuiz);
    expect(state.session.currentTermId).toBe(cardBeforeEval);
    expect(state.undoSnapshot).toBeNull();

    // Test yanıt sayısı, doğruluğu, doğrulanmış bilgi ve tekrar takvimi korunur
    expect(state.stats.quizAnsweredCount).toBe(2);
    expect(state.stats.quizCorrectCount).toBe(1);
    expect(state.progressMap[q1.termId].isVerifiedMastered).toBe(true);
    expect(state.progressMap[q1.termId].nextReviewDate).toBe(verifiedNextReview);
    expect(state.progressMap[q2.termId].nextReviewDate).toBe(wrongNextReview);
  });
});

describe('5 kartlık kişisel destede mini test sonrası tamamlanma ekranı (Hata 3)', () => {
  const today = '2026-12-23';

  function evaluateFive(start: CoreAppState): CoreAppState {
    let state = start;
    for (let i = 0; i < 5; i += 1) {
      state = applyCardEvaluation(state, 'know', content, today, 1000 + i, () => 0.1).next;
    }
    expect(state.session.activeQuiz).not.toBeNull();
    return state;
  }

  it('mini testi Şimdilik geç ile atlayınca tamamlanma ekranı gelir', () => {
    let state = evaluateFive(makeFiveCardCustomDeck(today));
    state = applySkipQuiz(state);

    expect(state.session.activeQuiz).toBeNull();
    expect(state.session.deckCompletedMessage).toBeTruthy();
  });

  it('mini testi tamamlayıp Desteye dön deyince tamamlanma ekranı gelir', () => {
    let state = evaluateFive(makeFiveCardCustomDeck(today));
    const q1 = state.session.activeQuiz!.items[0].question;
    state = applyQuizAnswer(state, q1.correctOptionId, today, 2000).next;
    state = applyQuizAdvance(state);
    const q2 = state.session.activeQuiz!.items[1].question;
    state = applyQuizAnswer(state, q2.correctOptionId, today, 2001).next;
    state = applyQuizAdvance(state);

    state = applyCloseQuizToDeck(state);
    expect(state.session.activeQuiz).toBeNull();
    expect(state.session.deckCompletedMessage).toBeTruthy();
  });

  it('test ortasında sayfa yenilendikten sonra çıkınca tamamlanma ekranı gelir ve Tekrar çalış yanlışları açar', () => {
    let state = evaluateFive(makeFiveCardCustomDeck(today));
    const q1 = state.session.activeQuiz!.items[0].question;
    const wrongOpt = q1.options.find((o) => o.id !== q1.correctOptionId)!;
    state = applyQuizAnswer(state, wrongOpt.id, today, 2000).next;
    state = applyQuizAdvance(state);

    // Sayfa yenileme simülasyonu
    const reloadedSession = restoreSessionState(
      JSON.parse(JSON.stringify(state.session)) as SessionState,
      state.progressMap,
      content.terms,
      today
    );
    state = { ...state, session: reloadedSession };
    expect(state.session.activeQuiz?.currentIndex).toBe(1);
    expect(state.session.activeQuiz?.items[0].isCorrect).toBe(false);

    // 2. soruyu doğru yanıtla ve önce Desteye dön davranışını kontrol et
    const q2 = state.session.activeQuiz!.items[1].question;
    state = applyQuizAnswer(state, q2.correctOptionId, today, 2001).next;
    state = applyQuizAdvance(state);

    const afterClose = applyCloseQuizToDeck(state);
    expect(afterClose.session.deckCompletedMessage).toBeTruthy();

    // Sonuç ekranındaki "Tekrar çalış" yanlış yanıtlanan terimin destesini açar
    const { next: studyWrong, started } = applyStudyWrongQuizTerms(state, content.termsById);
    expect(started).toBe(true);
    expect(studyWrong.session.currentDeckIds).toEqual([q1.termId]);
    expect(studyWrong.session.deckCompletedMessage).toBeNull();
    expect(studyWrong.session.mode).toBe('study');
  });

  it('ana destede 5 kart sonrası mini testten çıkınca normal kart akışı sürer', () => {
    let state = evaluateFive(makeInitialCore(today));
    state = applySkipQuiz(state);
    expect(state.session.activeQuiz).toBeNull();
    expect(state.session.deckCompletedMessage).toBeNull();
    expect(state.session.currentTermId).toBe(content.terms[5].id);
  });
});

describe('Deste sıralaması değiştiğinde açık kartın korunması (Hata 4)', () => {
  const today = '2026-12-23';
  const yesterday = '2026-12-22';

  it('aynı gün yenilemede tekrar kartı başa alınsa bile açık kart kimliğiyle korunur', () => {
    const progressMap = {
      govde: applyQuizOutcome(createEmptyProgress('govde'), false, today),
    };
    const savedSession: SessionState = {
      ...createInitialSession(content.terms, today),
      deckIndex: 2,
      currentTermId: 'satirlama',
      lastSessionDate: today,
    };

    const restored = restoreSessionState(savedSession, progressMap, content.terms, today);
    expect(restored.currentDeckIds[0]).toBe('govde');
    expect(restored.currentTermId).toBe('satirlama');
    expect(restored.currentDeckIds[restored.deckIndex]).toBe('satirlama');
  });

  it('yeni gün senaryosunda zamanı gelen ilk kart açılır', () => {
    const progressMap = {
      govde: applyQuizOutcome(createEmptyProgress('govde'), false, yesterday),
    };
    const savedSession: SessionState = {
      ...createInitialSession(content.terms, yesterday),
      deckIndex: 2,
      currentTermId: 'satirlama',
      lastSessionDate: yesterday,
    };

    const restored = restoreSessionState(savedSession, progressMap, content.terms, today);
    expect(restored.deckIndex).toBe(0);
    expect(restored.currentDeckIds[0]).toBe('govde');
    expect(restored.currentTermId).toBe('govde');
  });

  it('eski IndexedDB kaydında (currentTermId yok) terim kimliği eski deste ve indeksten çıkarılır', () => {
    const progressMap = {
      govde: applyQuizOutcome(createEmptyProgress('govde'), false, today),
    };
    const legacySession: SessionState = {
      currentDeckIds: content.terms.map((t) => t.id),
      deckIndex: 2, // 'satirlama'
      customDeckFilter: null,
      mode: 'explore',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: today,
      sessionInitialized: true,
    };

    const restored = restoreSessionState(legacySession, progressMap, content.terms, today);
    expect(restored.currentDeckIds[0]).toBe('govde');
    expect(restored.currentTermId).toBe('satirlama');
    expect(restored.currentDeckIds[restored.deckIndex]).toBe('satirlama');
  });

  it('kayıtlı terim artık içerikte yoksa ilk geçerli karta geçer', () => {
    const savedSession: SessionState = {
      ...createInitialSession(content.terms, today),
      deckIndex: 1,
      currentTermId: 'silinmis-terim',
      lastSessionDate: today,
    };

    const restored = restoreSessionState(savedSession, {}, content.terms, today);
    expect(restored.deckIndex).toBe(0);
    expect(restored.currentTermId).toBe(restored.currentDeckIds[0]);
  });
});
