import { describe, expect, it } from 'vitest';
import { loadAppContent, validateContent } from '../data/contentLoader';
import rawQuestions from '../data/questions.json';
import rawTerms from '../data/terms.json';
import {
  applyCardEvaluation,
  applyCloseQuizToDeck,
  applyDayRollover,
  applyDismissSwipeHint,
  applyExitCustomDeck,
  applyOpenTermInDeck,
  applyQuizAdvance,
  applyQuizAnswer,
  applySkipQuiz,
  applyStartCustomDeck,
  applyStudyWrongQuizTerms,
  applyUndo,
  createInitialSession,
  createInitialStats,
  orderDeckWithDueFirst,
  restoreSessionState,
  type CoreAppState,
} from '../state/useAppState';
import type { QuestionPool, SessionState, TermDataset } from '../types';
import { addLocalDays } from '../utils/date';
import { buildMiniQuiz } from '../utils/quizEngine';
import { applyCardSrsOutcome, applyQuizOutcome, createEmptyProgress, isCardDue } from '../utils/srs';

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

describe('Oturum ve kart işlemlerinin bütünlüğü', () => {
  const today = '2026-12-23';

  it('eski kayıtta tüm farklı terimler değerlendirilince bir kez kutlama hazırlar', () => {
    const state = makeInitialCore(today);
    const [first, last, ...others] = state.session.currentDeckIds;
    for (const id of [...others, 'artık-olmayan-terim']) {
      state.progressMap[id] = { ...createEmptyProgress(id), seen: true, discoveryXpAwarded: true };
    }
    state.session = restoreSessionState(state.session, state.progressMap, content.terms, today);
    const partial = applyCardEvaluation(state, 'know', content, today).next;
    expect(partial.session.discoveryCelebration).toBeUndefined();
    expect(partial.session.currentTermId).toBe(last);
    const full = applyCardEvaluation(partial, 'repeat', content, today).next;
    expect(full.session.discoveryCelebration).toBe('pending');
    expect(restoreSessionState(full.session, full.progressMap, content.terms, today)
      .discoveryCelebration).toBe('pending');
    full.session.discoveryCelebration = 'seen';
    const undone = applyUndo(full).next;
    expect(undone.progressMap[first].discoveryXpAwarded).toBe(true);
    expect(applyCardEvaluation(undone, 'know', content, today).next.session.discoveryCelebration)
      .toBe('seen');
    expect(createInitialSession(content.terms, today).discoveryCelebration).toBeUndefined();
  });

  it('önceden bitirilmiş eski oturumda tekrar yaparken kutlamayı açmaz', () => {
    const state = makeInitialCore(today);
    for (const id of state.session.currentDeckIds) {
      state.progressMap[id] = { ...createEmptyProgress(id), seen: true, discoveryXpAwarded: true };
    }
    state.session = restoreSessionState(state.session, state.progressMap, content.terms, today);
    expect(applyCardEvaluation(state, 'know', content, today).next.session.discoveryCelebration)
      .toBeUndefined();
  });

  it('üretilen sorularda seçenekler karışınca yalnızca ilgili terimi doğru sayar', () => {
    const { questions, termsById } = loadAppContent();
    for (const { termId } of questions.concept.filter((q) => q.isGenerated)) {
      const state = makeInitialCore(today);
      const quiz = buildMiniQuiz([termId], [termId], questions, [], () => 0);
      state.session.activeQuiz = quiz;
      const question = quiz?.items[0].question;
      if (question?.kind !== 'concept') throw new Error(`Kavram sorusu bulunamadı: ${termId}`);
      for (const option of question.options) {
        const { next } = applyQuizAnswer(state, option.id, today);
        const correct = option.label === termsById[termId].name;
        expect(next.stats.quizCorrectCount, `${termId} / ${option.label}`).toBe(correct ? 1 : 0);
      }
    }
  });

  it('Eski Biçem Rakamlar sorusunda seçenekler karışsa da yalnızca Rakam doğru sayılır', () => {
    const ids = ['eski-bicem-rakamlar'];
    const state = makeInitialCore(today);
    const quiz = buildMiniQuiz(ids, ids, loadAppContent().questions, [], () => 0);
    state.session.activeQuiz = quiz;
    const question = quiz?.items[0].question;
    expect(question?.prompt).toBe(
      'Küçük harflerle uyumlu olacak biçimde farklı yüksekliklerde tasarlanan; bazıları x-yüksekliğinde kalan, bazıları büyük harf yüksekliğine ulaşan, bazıları ise taban hattının altına inen takım aşağıdakilerden hangisinden oluşur?'
    );
    if (question?.kind !== 'concept') throw new Error('Kavram sorusu bulunamadı');
    expect(question.options.map((option) => option.label).sort()).toEqual(
      ['Serif', 'İşaret', 'Rakam', 'Harf'].sort()
    );
    for (const option of question.options) {
      const { next } = applyQuizAnswer(state, option.id, today);
      expect(next.stats.quizAnsweredCount).toBe(1);
      expect(next.stats.quizCorrectCount).toBe(option.label === 'Rakam' ? 1 : 0);
    }
  });

  it('ana desteyi iki kez bitirince 96 çentik, 38 mini test ve doğru yanıt sayıları korunur', () => {
    const full = loadAppContent();
    let state = makeInitialCore(today);
    let quizzes = 0;
    const visited = new Set<string>();
    for (let step = 0; step < 2 * full.terms.length; step++) {
      visited.add(state.session.currentTermId!);
      state = applyCardEvaluation(state, 'know', full, today, step, () => 0.25).next;
      if (!state.session.activeQuiz) continue;
      quizzes++;
      for (const item of state.session.activeQuiz.items) {
        const { question } = item;
        expect(visited.has(question.termId)).toBe(true);
        state = applyQuizAnswer(state, question.correctOptionId, today).next;
        state = applyQuizAdvance(state);
      }
      expect(state.session.activeQuiz?.completed).toBe(true);
      state = applyCloseQuizToDeck(state, full.terms, today);
    }
    expect(visited.size).toBe(96);
    expect(quizzes).toBe(38);
    expect(state.stats.dailyEvaluatedByDate[today]).toHaveLength(96);
    expect(state.stats.xp).toBe(960);
    expect(state.stats.quizAnsweredCount).toBe(76);
    expect(state.stats.quizCorrectCount).toBe(76);
    expect(state.session.currentTermId).toBe(full.terms[0].id);
  });

  function openQuiz() {
    let state = makeInitialCore(today);
    for (let i = 0; i < 5; i++) {
      state = applyCardEvaluation(state, 'know', content, today, i, () => 0.1).next;
    }
    return state;
  }

  it('Destem üzerinden liste veya kart açmak yarım testin yanıtını silmez', () => {
    const state = openQuiz();
    const answer = state.session.activeQuiz!.items[0].question.correctOptionId;
    const answered = applyQuizAnswer(state, answer, today).next;
    const id = content.terms[0].id;
    const fromList = applyStartCustomDeck(answered, 'known', content.terms, today);
    expect(fromList.started).toBe(false);
    expect(fromList.next).toBe(answered);
    expect(applyOpenTermInDeck(answered, id, content.terms)).toBe(answered);

    const skipped = applySkipQuiz(answered, content.terms, today);
    expect(applyStartCustomDeck(skipped, 'known', content.terms, today).started).toBe(true);
    expect(applyOpenTermInDeck(skipped, id, content.terms).session.currentTermId).toBe(id);
  });

  it('geri alma, değerlendirmeden sonra eklenen veya kaldırılan yer imine dokunmaz', () => {
    for (const saved of [false, true]) {
      const state = makeInitialCore(today);
      const id = state.session.currentTermId!;
      state.progressMap[id] = { ...createEmptyProgress(id), saved };
      const { next } = applyCardEvaluation(state, 'know', content, today);
      next.progressMap[id] = { ...next.progressMap[id], saved: !saved };
      const undo = applyUndo(next);
      expect(undo.restoredProgress?.saved).toBe(!saved);
      expect(undo.next.progressMap[id].selfStatus).toBe('none');
      expect(undo.next.stats.xp).toBe(0);
    }
  });

  it('başka sekmenin yeni mini test yanıtı ve tekrar takvimi eski geri alma kaydıyla silinmez', () => {
    const state = makeInitialCore(today);
    const id = state.session.currentTermId!;
    const { next } = applyCardEvaluation(state, 'know', content, today, 1000);
    next.progressMap[id] = applyQuizOutcome(next.progressMap[id], false, today, 2000);
    next.stats.quizAnsweredCount++;
    const undo = applyUndo(next);
    expect(undo.restoredProgress).toBeNull();
    expect(undo.next.progressMap[id].verifiedWrongCount).toBe(1);
    expect(undo.next.progressMap[id].nextReviewDate).toBe(today);
    expect(undo.next.stats.xp).toBe(10);
  });

  it('ilişkili terimden başlangıç kartına geri gidildiğinde aynı kart iki kez sorulmaz', () => {
    const start = makeInitialCore(today);
    const [first, second] = start.session.currentDeckIds;
    const related = applyOpenTermInDeck(start, second, content.terms);
    const back = applyOpenTermInDeck(related, first, content.terms);
    const { next } = applyCardEvaluation(back, 'know', content, today);
    expect(next.session.currentTermId).toBe(second);
    expect(applyUndo(next).next.session.currentTermId).toBe(first);
  });

  it('geçersiz yanıt istatistiklere işlenmez ve yanıtlanmayan soru atlanmaz', () => {
    const state = openQuiz();
    expect(applyQuizAnswer(state, 'olmayan-secenek', today).next).toBe(state);
    expect(applyQuizAdvance(state)).toBe(state);
    const answer = state.session.activeQuiz!.items[0].question.correctOptionId;
    const second = applyQuizAdvance(applyQuizAnswer(state, answer, today).next);
    expect(applyQuizAdvance(second)).toBe(second);
  });

  it('eski oturumda eksik soru geçmişi ve yinelenen kartlar beşinci kartı bozmaz', () => {
    const session = createInitialSession(content.terms, today);
    session.currentDeckIds.push(session.currentDeckIds[0]);
    session.roundEvaluatedIds = session.currentDeckIds.slice(1, 5);
    session.roundEvaluatedIds.push(session.roundEvaluatedIds[0]);
    Reflect.deleteProperty(session, 'usedQuestionIds');
    const restored = restoreSessionState(session, {}, content.terms, today);
    expect(restored.currentDeckIds).toHaveLength(content.terms.length);
    expect(restored.roundEvaluatedIds).toHaveLength(4);
    const state = { ...makeInitialCore(today), session: restored };
    expect(applyCardEvaluation(state, 'know', content, today).openedQuiz).toBe(true);
  });

  it('geçersiz mini test kaydı yeniden açılışı engellemez', () => {
    const { session } = openQuiz();
    const quiz = session.activeQuiz!;
    const empty = { ...quiz, items: [] };
    const broken = { ...quiz, items: [{ question: { ...quiz.items[0].question, options: [] } }] };
    for (const invalid of [empty, broken, { ...quiz, currentIndex: 99 }]) {
      const restored = restoreSessionState(
        { ...session, activeQuiz: invalid } as SessionState, {}, content.terms, today
      );
      expect(restored.activeQuiz).toBeNull();
      expect(restored.currentTermId).toBe(session.currentTermId);
    }
  });

  it('sürüm geçişinde mini test yanıtlarını korur ve yeni kartı ana desteye ekler', () => {
    const state = openQuiz();
    const quiz = state.session.activeQuiz!;
    const { session } = applyQuizAnswer(state, quiz.items[0].question.correctOptionId, today).next;
    const missing = session.currentDeckIds.pop()!;
    const restored = restoreSessionState(session, state.progressMap, content.terms, today);
    expect(restored.activeQuiz).toEqual(session.activeQuiz);
    expect(restored.currentDeckIds).toContain(missing);
  });

  it('kişisel destede ertesi gün yenileme, açık kartı ve ana deste sıralama tarihini korur', () => {
    const { session } = applyCardEvaluation(makeFiveCardCustomDeck(today), 'know', content, today).next;
    const restored = restoreSessionState(session, {}, content.terms, addLocalDays(today, 1));
    expect(restored.currentTermId).toBe(session.currentTermId);
    expect(restored.deckOrderDate).toBe(today);
    expect(restored.currentDeckIds).toEqual(session.currentDeckIds);
  });

  it('tüm kartları kaldırılan kişisel destenin filtresi ana destede kalmaz', () => {
    const { session } = makeFiveCardCustomDeck(today);
    session.currentDeckIds = ['kaldirilan-terim'];
    const restored = restoreSessionState(session, {}, content.terms, today);
    expect(restored.currentDeckIds).toHaveLength(content.terms.length);
    expect(restored.customDeckFilter).toBeNull();
  });
});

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

  it('aynı gün yenilemede deste sırası değişmez ve açık kart kimliğiyle korunur', () => {
    const progressMap = {
      govde: applyQuizOutcome(createEmptyProgress('govde'), false, today),
    };
    const originalDeck = content.terms.map((t) => t.id);
    const savedSession: SessionState = {
      ...createInitialSession(content.terms, today),
      currentDeckIds: originalDeck,
      deckIndex: 2,
      currentTermId: 'satirlama',
      lastSessionDate: today,
    };

    const restored = restoreSessionState(savedSession, progressMap, content.terms, today);
    expect(restored.currentDeckIds).toEqual(originalDeck);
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

  it('eski IndexedDB kaydında (currentTermId yok) aynı gün sırası korunarak terim kimliği eski indeksten çıkarılır', () => {
    const progressMap = {
      govde: applyQuizOutcome(createEmptyProgress('govde'), false, today),
    };
    const originalDeck = content.terms.map((t) => t.id);
    const legacySession: SessionState = {
      currentDeckIds: originalDeck,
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
    expect(restored.currentDeckIds).toEqual(originalDeck);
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

describe('Yeni gün sırası — K1 (Faz 1 #1)', () => {
  it('14 gün boyunca günde 5 kart çalışan biri en az 20 farklı terim görür ve her gün en az 1 yeni kart alır', () => {
    let day = '2026-12-01';
    let state = makeInitialCore(day);
    const seenTerms = new Set<string>();

    for (let d = 0; d < 14; d += 1) {
      if (d > 0) {
        day = addLocalDays(day, 1);
        state = {
          ...state,
          session: restoreSessionState(state.session, state.progressMap, content.terms, day),
          undoSnapshot: null,
        };
      }

      const unseenBeforeToday = content.terms.some(
        (t) => !state.progressMap[t.id]?.seen && state.progressMap[t.id]?.selfStatus !== 'know' && state.progressMap[t.id]?.selfStatus !== 'repeat'
      );
      const firstFiveIds = state.session.currentDeckIds.slice(0, 5);
      if (unseenBeforeToday) {
        const hasNewCard = firstFiveIds.some((id) => !state.progressMap[id]?.seen);
        expect(hasNewCard, `Day ${d + 1} (${day}) should include at least 1 unseen card in first 5`).toBe(true);
      }

      for (let i = 0; i < 5; i += 1) {
        const evalRes = applyCardEvaluation(state, 'know', content, day, d * 1000 + i, () => 0.1);
        state = evalRes.next;
        if (evalRes.updatedProgress) {
          seenTerms.add(evalRes.updatedProgress.termId);
        }
        if (state.session.activeQuiz) {
          state = applySkipQuiz(state);
        }
      }
    }

    expect(seenTerms.size).toBeGreaterThanOrEqual(20);
  });

  it('zamanı gelen tekrarlarla görülmemiş terimleri 2:1 oranında karıştırır ve zamanı gelmemişleri sona alır', () => {
    const today = '2026-12-23';
    const ids = content.terms.map((t) => t.id);
    const [d1, d2, d3, d4, u1, u2] = ids;

    const progressMap = {
      [d1]: applyCardSrsOutcome(createEmptyProgress(d1), 'repeat', addLocalDays(today, -2)),
      [d2]: applyCardSrsOutcome(createEmptyProgress(d2), 'repeat', addLocalDays(today, -1)),
      [d3]: applyCardSrsOutcome(createEmptyProgress(d3), 'repeat', today),
      [d4]: applyCardSrsOutcome(createEmptyProgress(d4), 'repeat', today),
      [u1]: applyCardSrsOutcome(createEmptyProgress(u1), 'know', today),
      [u2]: applyCardSrsOutcome(createEmptyProgress(u2), 'know', today),
    };

    const ordered = orderDeckWithDueFirst(content.terms, progressMap, today);
    expect(ordered[0]).toBe(d1);
    expect(ordered[1]).toBe(d2);
    // 3. kart görülmemiş olmalı (2 tekrar : 1 yeni)
    expect(ordered[2]).toBe(ids[6]);
    expect(ordered[3]).toBe(d3);
    expect(ordered[4]).toBe(d4);
    expect(ordered[5]).toBe(ids[7]);
    // Zamanı gelmemiş kartlar sona kalmalı
    expect(ordered.slice(-2).sort()).toEqual([u1, u2].sort());
  });
});

describe('Kart kaydırmalarının SRS takvimi ve geri alma (Faz 1 #2)', () => {
  it('zamanı gelmiş karta Biliyorum deyince due sayısı düşer, Tekrar et ekler, Geri al takvimi döndürür', () => {
    const yesterday = '2026-12-22';
    const today = '2026-12-23';
    const firstId = content.terms[0].id;
    const secondId = content.terms[1].id;

    let state = makeInitialCore(today);
    state.progressMap[firstId] = applyCardSrsOutcome(createEmptyProgress(firstId), 'repeat', yesterday);
    state.session.currentDeckIds = [firstId, secondId, ...content.terms.slice(2).map((t) => t.id)];
    state.session.currentTermId = firstId;

    const countDue = (s: CoreAppState) =>
      Object.values(s.progressMap).filter((p) => isCardDue(p, today)).length;

    expect(countDue(state)).toBe(1);

    // Zamanı gelmiş karta Biliyorum -> due 1 -> 0
    const knowRes = applyCardEvaluation(state, 'know', content, today, 1000, () => 0.1);
    state = knowRes.next;
    expect(countDue(state)).toBe(0);
    expect(state.progressMap[firstId].srsStage).toBe(1);
    expect(state.progressMap[firstId].nextReviewDate).toBe(addLocalDays(today, 1));

    // Geri al -> due 0 -> 1 ve önceki takvim geri gelir
    state = applyUndo(state).next;
    expect(countDue(state)).toBe(1);
    expect(state.progressMap[firstId].srsStage).toBe(0);
    expect(state.progressMap[firstId].selfStatus).toBe('repeat');
    expect(state.progressMap[firstId].nextReviewDate).toBe(yesterday);

    // Tekrar et -> due olarak kalır
    state = applyCardEvaluation(state, 'know', content, today, 2000, () => 0.1).next;
    expect(countDue(state)).toBe(0);
    state = applyCardEvaluation(state, 'repeat', content, today, 3000, () => 0.1).next;
    expect(countDue(state)).toBe(1);
    expect(state.progressMap[secondId].selfStatus).toBe('repeat');
    expect(state.progressMap[secondId].nextReviewDate).toBe(today);
  });
});

describe('Gün değişimi ve expectedTermId kilidi (Faz 1 #3 ve #4)', () => {
  it('applyDayRollover ana desteyi yeni gün için sıralar ancak aktif mini testi ve kişisel desteyi bozmaz', () => {
    const day1 = '2026-12-23';
    const day2 = '2026-12-24';

    // 1. Ana deste: yeni güne geçince K1 sırası ve index 0
    let mainState = makeInitialCore(day1);
    mainState = applyCardEvaluation(mainState, 'repeat', content, day1, 1000, () => 0.1).next;
    const rolled = applyDayRollover(mainState, content.terms, day2);
    expect(rolled.session.lastSessionDate).toBe(day2);
    expect(rolled.session.deckIndex).toBe(0);
    expect(rolled.session.currentDeckIds[0]).toBe(content.terms[0].id);
    expect(rolled.undoSnapshot).toBeNull();

    // 2. Aktif mini test korunur
    let quizState = makeInitialCore(day1);
    for (let i = 0; i < 5; i += 1) {
      quizState = applyCardEvaluation(quizState, 'know', content, day1, 1000 + i, () => 0.1).next;
    }
    expect(quizState.session.activeQuiz).not.toBeNull();
    const rolledQuiz = applyDayRollover(quizState, content.terms, day2);
    expect(rolledQuiz.session.activeQuiz?.id).toBe(quizState.session.activeQuiz?.id);

    // 3. Kişisel deste korunur
    const customState = makeFiveCardCustomDeck(day1);
    const rolledCustom = applyDayRollover(customState, content.terms, day2);
    expect(rolledCustom.session.customDeckFilter).toBe('saved');
    expect(rolledCustom.session.currentDeckIds).toEqual(customState.session.currentDeckIds);
    expect(rolledCustom.session.lastSessionDate).toBe(day2);
  });

  it('applyCardEvaluation beklenen termId uyuşmazsa işlem yapmaz', () => {
    const today = '2026-12-23';
    const state = makeInitialCore(today);
    const res = applyCardEvaluation(state, 'know', content, today, 1000, () => 0.1, 'baska-terim');
    expect(res.updatedProgress).toBeNull();
    expect(res.next.stats.xp).toBe(0);
    expect(res.next.session.currentTermId).toBe(content.terms[0].id);
  });
});

describe('Mini testte görülmemiş terim sızmaması ve kullanılmış havuz sıfırlaması (Faz 2 #7)', () => {
  it('kullanılmış soru havuzu tükenince sıfırlanır ve görülmemiş terim sorulmaz', () => {
    const today = '2026-12-23';
    const fiveIds = content.terms.slice(0, 5).map((t) => t.id);
    const exhaustedIds = [
      ...content.questions.concept.filter((q) => fiveIds.includes(q.termId)).map((q) => q.id),
      ...content.questions.visual.filter((q) => fiveIds.includes(q.termId)).map((q) => q.id),
    ];

    let state = makeInitialCore(today);
    state.session.usedQuestionIds = [...exhaustedIds];

    for (let i = 0; i < 5; i += 1) {
      state = applyCardEvaluation(state, 'know', content, today, 1000 + i, () => 0.1).next;
    }

    expect(state.session.activeQuiz).not.toBeNull();
    for (const item of state.session.activeQuiz!.items) {
      expect(fiveIds).toContain(item.question.termId);
    }
    expect(state.session.usedQuestionIds.length).toBeLessThanOrEqual(2);
  });
});

describe('Ana deste konumunun korunması (Faz 3 #14)', () => {
  it('kişisel destede çalışıp yeniledikten sonra ana destenin beşinci kartı testi açar', () => {
    const today = '2026-12-23';
    let state = makeInitialCore(today);
    for (let i = 0; i < 4; i++) {
      state = applyCardEvaluation(state, 'know', content, today).next;
    }
    const mainRound = state.session.roundEvaluatedIds;
    const savedId = content.terms[12].id;
    state.progressMap[savedId] = { ...createEmptyProgress(savedId), saved: true };
    state = applyStartCustomDeck(state, 'saved', content.terms, today).next;
    state = applyCardEvaluation(state, 'repeat', content, today).next;
    expect(state.session.roundEvaluatedIds).toEqual([savedId]);
    state.session = restoreSessionState(structuredClone(state.session), state.progressMap, content.terms, today);
    state = applyExitCustomDeck(state, content.terms, today);
    expect(state.session.roundEvaluatedIds).toEqual(mainRound);
    expect(applyCardEvaluation(state, 'know', content, today).openedQuiz).toBe(true);
  });

  it('kişisel liste dışındaki bir karta geçince yalnızca ana destenin turunu ve modunu sürdürür', () => {
    const today = '2026-12-23';
    let state = applyCardEvaluation(makeInitialCore(today), 'know', content, today).next;
    const mainRound = state.session.roundEvaluatedIds;
    const mainId = state.session.currentTermId;
    const savedId = content.terms[7].id;
    state.progressMap[savedId] = { ...createEmptyProgress(savedId), saved: true };
    state = applyStartCustomDeck(state, 'saved', content.terms, today).next;
    state = applyCardEvaluation(state, 'know', content, today).next;
    state = applyOpenTermInDeck(state, content.terms[8].id, content.terms);
    expect(state.session.roundEvaluatedIds).toEqual(mainRound);
    expect(state.session.mode).toBe('explore');
    expect(applyCardEvaluation(state, 'know', content, today).next.session.currentTermId).toBe(mainId);
  });

  it('eski ana deste kaydında tur bilgisi yoksa yeni bir tur başlatır', () => {
    const state = makeFiveCardCustomDeck();
    const deckIds = content.terms.map((term) => term.id);
    state.session.savedMainDeck = { deckIds, termId: deckIds[4], deckIndex: 4, mode: 'explore' };
    const restored = applyExitCustomDeck(state, content.terms, state.session.lastSessionDate);
    expect(restored.session.roundEvaluatedIds).toEqual([]);
    expect(restored.session.currentTermId).toBe(deckIds[4]);
  });

  it('eski sürümde ilişkili kartta kalan tur, kişisel desteden ertesi gün dönünce de sürer', () => {
    const today = '2026-12-23';
    const state = applyCardEvaluation(makeInitialCore(today), 'know', content, today).next;
    const related = applyOpenTermInDeck(state, content.terms[6].id, content.terms);
    delete related.session.returnToMainDeck!.roundEvaluatedIds;
    const custom = applyStartCustomDeck(related, 'known', content.terms, today).next;
    const tomorrow = addLocalDays(today, 1);
    const main = applyExitCustomDeck(custom, content.terms, tomorrow);
    expect(main.session.deckOrderDate).toBe(tomorrow);
    expect(main.session.roundEvaluatedIds).toEqual(state.session.roundEvaluatedIds);
  });

  it('kişisel desteye girip çıkınca ana destenin sırası, kartı ve modu korunur', () => {
    const today = '2026-12-23';
    let state = makeInitialCore(today);
    // 7. karta ilerle (index 6)
    const seventhId = state.session.currentDeckIds[6];
    const originalDeck = [...state.session.currentDeckIds];
    state.session.deckIndex = 6;
    state.session.currentTermId = seventhId;
    state.session.mode = 'explore';
    // 2 kartı kaydedilmiş yap
    state.progressMap[content.terms[0].id] = {
      ...createEmptyProgress(content.terms[0].id),
      saved: true,
    };
    state.progressMap[content.terms[1].id] = {
      ...createEmptyProgress(content.terms[1].id),
      saved: true,
    };

    const entered = applyStartCustomDeck(state, 'saved', content.terms, today);
    expect(entered.started).toBe(true);
    state = entered.next;
    expect(state.session.customDeckFilter).toBe('saved');
    expect(state.session.currentDeckIds.length).toBe(2);

    // Kişisel destede 1 kart değerlendir
    state = applyCardEvaluation(state, 'know', content, today, 1000, () => 0.1).next;

    // Çıkınca ana deste ve 7. kart geri gelmeli
    state = applyExitCustomDeck(state, content.terms, today);
    expect(state.session.customDeckFilter).toBeNull();
    expect(state.session.currentDeckIds).toEqual(originalDeck);
    expect(state.session.deckIndex).toBe(6);
    expect(state.session.currentTermId).toBe(seventhId);
    expect(state.session.mode).toBe('explore');
  });

  it('yanlışlar destesine geçip çıkınca ana destedeki konum korunur', () => {
    const today = '2026-12-23';
    let state = makeInitialCore(today);
    const originalDeck = [...state.session.currentDeckIds];
    for (let i = 0; i < 5; i += 1) {
      state = applyCardEvaluation(state, 'know', content, today, 1000 + i, () => 0.1).next;
    }
    expect(state.session.activeQuiz).not.toBeNull();
    const expectedMainTerm = state.session.currentTermId;
    const expectedMainIndex = state.session.deckIndex;

    const q1 = state.session.activeQuiz!.items[0].question;
    const wrongOpt = q1.options.find((o) => o.id !== q1.correctOptionId)!;
    state = applyQuizAnswer(state, wrongOpt.id, today, 2000).next;
    state = applyQuizAdvance(state);
    const q2 = state.session.activeQuiz!.items[1].question;
    state = applyQuizAnswer(state, q2.correctOptionId, today, 2001).next;
    state = applyQuizAdvance(state);

    state = applyStudyWrongQuizTerms(state, content.termsById).next;
    expect(state.session.customDeckFilter).toBe('repeat');

    state = applyExitCustomDeck(state, content.terms, today);
    expect(state.session.customDeckFilter).toBeNull();
    expect(state.session.currentDeckIds).toEqual(originalDeck);
    expect(state.session.currentTermId).toBe(expectedMainTerm);
    expect(state.session.deckIndex).toBe(expectedMainIndex);
  });

  it('ilişkili terime atlayıp değerlendirince (zincirleme ve geri alma dâhil) başlangıç kartına döner', () => {
    const today = '2026-12-23';
    let state = makeInitialCore(today);
    const startId = state.session.currentDeckIds[6];
    const relY = state.session.currentDeckIds[20];
    const relZ = state.session.currentDeckIds[35];
    state.session.deckIndex = 6;
    state.session.currentTermId = startId;

    // X -> Y -> Z zincirleme atlama
    state = applyOpenTermInDeck(state, relY, content.terms);
    expect(state.session.currentTermId).toBe(relY);
    state = applyOpenTermInDeck(state, relZ, content.terms);
    expect(state.session.currentTermId).toBe(relZ);

    // Z değerlendirilince X'e dönmeli
    state = applyCardEvaluation(state, 'know', content, today, 1000, () => 0.1).next;
    expect(state.session.currentTermId).toBe(startId);
    expect(state.session.deckIndex).toBe(6);

    // Geri al -> Z'ye döner ve tekrar değerlendirilince yine X'e döner
    state = applyUndo(state).next;
    expect(state.session.currentTermId).toBe(relZ);
    state = applyCardEvaluation(state, 'repeat', content, today, 1500, () => 0.1).next;
    expect(state.session.currentTermId).toBe(startId);
    expect(state.session.deckIndex).toBe(6);
  });

  it('eski IndexedDB biçiminde (savedMainDeck/returnToMainDeck tanımsız) hatasız çalışır', () => {
    const today = '2026-12-23';
    const legacySession: SessionState = {
      currentDeckIds: content.terms.slice(0, 3).map((t) => t.id),
      deckIndex: 1,
      customDeckFilter: 'saved',
      mode: 'study',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: today,
      sessionInitialized: true,
    };

    const restored = restoreSessionState(legacySession, {}, content.terms, today);
    expect(restored.currentTermId).toBe(content.terms[1].id);
    const core: CoreAppState = {
      progressMap: {},
      stats: createInitialStats(),
      session: restored,
      undoSnapshot: null,
    };
    const exited = applyExitCustomDeck(core, content.terms, today);
    expect(exited.session.customDeckFilter).toBeNull();
    expect(exited.session.currentDeckIds.length).toBe(content.terms.length);
  });
});

describe('K6 tek seferlik kaydırma ipucu (Faz 4)', () => {
  it('yeni oturumda ipucu görünür, ilk değerlendirme veya kapatmada kalıcı gizlenir, eski kayıtlarda gizlidir', () => {
    const today = '2026-12-23';
    const initial = makeInitialCore(today);
    expect(initial.session.swipeHintSeen).toBe(false);

    // Kapatma
    const dismissed = applyDismissSwipeHint(initial);
    expect(dismissed.session.swipeHintSeen).toBe(true);

    // İlk değerlendirme
    const evaluated = applyCardEvaluation(initial, 'know', content, today, 1000, () => 0.1).next;
    expect(evaluated.session.swipeHintSeen).toBe(true);

    // Eski IndexedDB kaydı (swipeHintSeen tanımsız) + geçmiş ilerleme -> gizli
    const legacySession: SessionState = {
      currentDeckIds: content.terms.map((t) => t.id),
      deckIndex: 2,
      customDeckFilter: null,
      mode: 'explore',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: today,
      sessionInitialized: true,
    };
    const progressWithHistory = {
      [content.terms[0].id]: { ...createEmptyProgress(content.terms[0].id), seen: true },
    };
    const restored = restoreSessionState(legacySession, progressWithHistory, content.terms, today);
    expect(restored.swipeHintSeen).toBe(true);

    // Oturum kaydı olmayan ama ilerleme geçmişi bulunan eski kullanıcı -> gösterim çıkmaz
    const restoredFromNullWithHistory = restoreSessionState(
      null,
      progressWithHistory,
      content.terms,
      today
    );
    expect(restoredFromNullWithHistory.swipeHintSeen).toBe(true);

    // Temiz kullanıcı -> gösterim açık
    const restoredFresh = restoreSessionState(null, {}, content.terms, today);
    expect(restoredFresh.swipeHintSeen).toBe(false);
  });
});

describe('#3 deckOrderDate ile yeni gün sırası tüm dönüş yollarında uygulanır', () => {
  it('kişisel deste açıkken gün değişince "Ana deste"ye dönüldüğünde bugünün sırası kurulur', () => {
    const day1 = '2026-12-20';
    const day2 = '2026-12-21';
    let state = makeInitialCore(day1);

    // Kişisel deste için 1 kart kaydet, tekrar zamanı day2 olan başka bir kart ekle
    const savedId = content.terms[4].id;
    const dueId = content.terms[20].id;
    state.progressMap[savedId] = {
      ...createEmptyProgress(savedId),
      saved: true,
      seen: true,
      selfStatus: 'know',
      srsStage: 2,
      nextReviewDate: '2026-12-28',
    };
    state.progressMap[dueId] = {
      ...createEmptyProgress(dueId),
      seen: true,
      selfStatus: 'repeat',
      srsStage: 0,
      nextReviewDate: day2,
    };

    state.session.deckIndex = 3;
    state.session.currentTermId = content.terms[3].id;
    state = applyStartCustomDeck(state, 'saved', content.terms, day1).next;
    expect(state.session.customDeckFilter).toBe('saved');

    // Gün değişti (kişisel deste açıkken sıra değişmemeli, deckOrderDate day1 kalmalı)
    state = applyDayRollover(state, content.terms, day2);
    expect(state.session.customDeckFilter).toBe('saved');
    expect(state.session.lastSessionDate).toBe(day2);
    expect(state.session.deckOrderDate).toBe(day1);

    // "Ana deste"ye dönünce dünkü sıra yerine bugünün sırası kurulmalı
    state = applyExitCustomDeck(state, content.terms, day2);
    expect(state.session.customDeckFilter).toBeNull();
    expect(state.session.deckOrderDate).toBe(day2);
    expect(state.session.currentDeckIds[0]).toBe(dueId);
    expect(state.session.currentTermId).toBe(dueId);
    expect(state.session.deckIndex).toBe(0);
  });

  it('uygulama açıkken gece yarısı geçilip eylem yapılınca (lastSessionDate=today, deckOrderDate=yesterday) sayfaya dönüş veya yeniden açılış yeni sırayı kurar', () => {
    const day1 = '2026-12-20';
    const day2 = '2026-12-21';
    let state = makeInitialCore(day1);
    const dueId = content.terms[18].id;
    state.progressMap[dueId] = {
      ...createEmptyProgress(dueId),
      seen: true,
      selfStatus: 'repeat',
      srsStage: 0,
      nextReviewDate: day2,
    };

    // syncLiveTodayForAction sonrası durum: lastSessionDate=day2, deckOrderDate=day1
    state.session.deckIndex = 5;
    state.session.currentTermId = content.terms[5].id;
    state.session.lastSessionDate = day2;
    state.session.deckOrderDate = day1;

    // Sayfaya dönüş (applyDayRollover)
    const afterFocus = applyDayRollover(state, content.terms, day2);
    expect(afterFocus.session.deckOrderDate).toBe(day2);
    expect(afterFocus.session.currentDeckIds[0]).toBe(dueId);
    expect(afterFocus.session.currentTermId).toBe(dueId);

    // Yeniden açılış (restoreSessionState)
    const afterReload = restoreSessionState(state.session, state.progressMap, content.terms, day2);
    expect(afterReload.deckOrderDate).toBe(day2);
    expect(afterReload.currentDeckIds[0]).toBe(dueId);
    expect(afterReload.currentTermId).toBe(dueId);
  });

  it('yarım mini test sürerken gün değişirse testi geçince veya kapatınca ana destede bugünün sırası kurulur', () => {
    const day1 = '2026-12-20';
    const day2 = '2026-12-21';
    let state = makeInitialCore(day1);
    for (let i = 0; i < 5; i += 1) {
      state = applyCardEvaluation(state, 'know', content, day1, 1000 + i, () => 0.1).next;
    }
    expect(state.session.activeQuiz).not.toBeNull();

    const dueId = content.terms[22].id;
    state.progressMap[dueId] = {
      ...createEmptyProgress(dueId),
      seen: true,
      selfStatus: 'repeat',
      srsStage: 0,
      // day1'den kalan gecikmiş tekrar, day2'deki diğer tekrarlardan önce gelir
      nextReviewDate: day1,
    };

    // Test sürerken gün değişti
    state = applyDayRollover(state, content.terms, day2);
    expect(state.session.activeQuiz).not.toBeNull();
    expect(state.session.deckOrderDate).toBe(day1);

    // Şimdilik geç
    const skipped = applySkipQuiz(state, content.terms, day2);
    expect(skipped.session.activeQuiz).toBeNull();
    expect(skipped.session.deckOrderDate).toBe(day2);
    expect(skipped.session.currentDeckIds[0]).toBe(dueId);
    expect(skipped.session.currentTermId).toBe(dueId);

    // Desteye dön
    const closed = applyCloseQuizToDeck(state, content.terms, day2);
    expect(closed.session.activeQuiz).toBeNull();
    expect(closed.session.deckOrderDate).toBe(day2);
    expect(closed.session.currentDeckIds[0]).toBe(dueId);
    expect(closed.session.currentTermId).toBe(dueId);
  });

  it('eski kayıtta deckOrderDate yoksa lastSessionDate esas alınır', () => {
    const day1 = '2026-12-20';
    const day2 = '2026-12-21';
    const dueId = content.terms[15].id;
    const progressMap = {
      [dueId]: {
        ...createEmptyProgress(dueId),
        seen: true,
        selfStatus: 'repeat' as const,
        srsStage: 0,
        nextReviewDate: day2,
      },
    };
    const legacySession: SessionState = {
      currentDeckIds: content.terms.map((t) => t.id),
      deckIndex: 4,
      customDeckFilter: null,
      mode: 'explore',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: day1,
      sessionInitialized: true,
    };

    const sameDayRestored = restoreSessionState(legacySession, progressMap, content.terms, day1);
    expect(sameDayRestored.currentTermId).toBe(content.terms[4].id);

    const nextDayRestored = restoreSessionState(legacySession, progressMap, content.terms, day2);
    expect(nextDayRestored.deckOrderDate).toBe(day2);
    expect(nextDayRestored.currentTermId).toBe(dueId);
  });
});

describe('çentik bildirim metinleri (XP -> çentik arayüz değişikliği)', () => {
  it('ilk değerlendirmede +1 çentik bildirimi döner, XP metni içermez ve stats.xp hesabı korunur', () => {
    const today = '2026-12-26';
    const initial = makeInitialCore(today);

    const knowRes = applyCardEvaluation(initial, 'know', content, today, 1000, () => 0.1);
    expect(knowRes.toastMessage).toBe('Biliyorum olarak işaretlendi · +1 çentik');
    expect(knowRes.toastMessage).not.toMatch(/\bXP\b/);
    expect(knowRes.next.stats.xp).toBe(10);

    const repeatRes = applyCardEvaluation(knowRes.next, 'repeat', content, today, 2000, () => 0.1);
    expect(repeatRes.toastMessage).toBe('Tekrar listene eklendi · +1 çentik');
    expect(repeatRes.toastMessage).not.toMatch(/\bXP\b/);
    expect(repeatRes.next.stats.xp).toBe(20);
  });
});
