import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { CardDeck } from './components/CardDeck';
import { CollectionView } from './components/CollectionView';
import {
  IconArrowLeft,
  IconArrowRight,
  IconArrowUpRight,
  IconCards,
  IconChart,
  IconDice,
  IconFlip,
  IconRepeat,
  IconSpark,
} from './components/Icons';
import { ProgressView } from './components/ProgressView';
import { QuizCard } from './components/QuizCard';
import { ShareResultDialog } from './components/ShareResultDialog';
import { TermDetailSheet } from './components/TermDetailSheet';
import { loadAppContent } from './data/contentLoader';
import { registerServiceWorker } from './pwa/registerSW';
import { useAppState } from './state/useAppState';
import { padTwo } from './utils/turkish';

const DICTIONARY_URL = 'https://tipografitoplulugu.github.io/sozluk/';

export default function App() {
  const content = useMemo(() => loadAppContent(), []);
  const state = useAppState(content);
  const [swUpdateFn, setSwUpdateFn] = useState<(() => void) | null>(null);
  const [pendingExit, setPendingExit] = useState<{ dir: 'left' | 'right'; termId: string } | null>(null);
  const [diceRolling, setDiceRolling] = useState(false);
  const [shareDialog, setShareDialog] = useState<'celebration' | 'progress' | null>(null);
  const [swipeDemoInterrupted, setSwipeDemoInterrupted] = useState(false);
  const [swipeDemoPaused, setSwipeDemoPaused] = useState(false);
  const pendingExitRef = useRef<{ dir: 'left' | 'right'; termId: string } | null>(null);
  const exitTimerRef = useRef<number | null>(null);
  const diceTimerRef = useRef<number | null>(null);

  const { celebrationPending, markCelebrationSeen } = state;
  useEffect(() => {
    if (celebrationPending && !state.activeQuiz && state.view === 'discover' && !state.detailTermId) {
      setShareDialog('celebration');
      markCelebrationSeen();
    }
  }, [celebrationPending, state.activeQuiz, state.view, state.detailTermId, markCelebrationSeen]);

  useEffect(() => {
    return registerServiceWorker({
      onUpdateReady: (applyUpdate) => {
        setSwUpdateFn(() => applyUpdate);
      },
    });
  }, []);

  const triggerActionEvaluate = (action: 'know' | 'repeat') => {
    if (!state.ready) return;
    const termId = state.currentTerm?.id;
    if (!termId || state.activeQuiz || pendingExitRef.current) return;
    const nextPending = { dir: action === 'know' ? ('right' as const) : ('left' as const), termId };
    pendingExitRef.current = nextPending;
    setPendingExit(nextPending);
    if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
    exitTimerRef.current = window.setTimeout(() => {
      pendingExitRef.current = null;
      setPendingExit(null);
      state.evaluateCard(action, termId);
    }, 310);
  };

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) window.clearTimeout(exitTimerRef.current);
      if (diceTimerRef.current !== null) window.clearTimeout(diceTimerRef.current);
    };
  }, []);

  // Klavye kısayolları (form kontrolleri odaktayken devre dışı)
  const onKeyDown = useEffectEvent((e: KeyboardEvent) => {
    if (shareDialog || e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.key === 'Escape' && state.detailTermId) {
      e.preventDefault();
      state.closeDetail();
      return;
    }

    const target = e.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return;
    }

    if (!state.ready || state.view !== 'discover' || state.detailTermId || state.activeQuiz || !state.currentTerm) {
      return;
    }

    const isInteractiveControl =
      target instanceof Element && Boolean(target.closest('button, a, [role="button"]'));
    if (e.key === ' ' && isInteractiveControl) {
      return;
    }

    if (e.repeat || pendingExitRef.current) {
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft' || e.key === ' ') {
        e.preventDefault();
      }
      return;
    }

    if (e.key === 'ArrowRight') {
      e.preventDefault();
      triggerActionEvaluate('know');
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      triggerActionEvaluate('repeat');
    } else if (e.key === ' ') {
      e.preventDefault();
      state.toggleFlip();
    }
  });

  useEffect(() => {
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const isExiting = Boolean(pendingExit);

  const swipeDemoEligible =
    state.showSwipeHint &&
    state.view === 'discover' &&
    state.mode === 'explore' &&
    !state.isFlipped &&
    !state.detailTermId &&
    !pendingExit &&
    !swipeDemoInterrupted;

  useEffect(() => {
    if (!swipeDemoEligible) {
      setSwipeDemoPaused(false);
      return;
    }

    let awaitingRelease = false;
    let releaseTimer: number | null = null;

    const finishInterrupt = () => {
      if (releaseTimer) {
        window.clearTimeout(releaseTimer);
        releaseTimer = null;
      }
      awaitingRelease = false;
      setSwipeDemoPaused(false);
      setSwipeDemoInterrupted(true);
    };

    const onKeyDown = () => {
      finishInterrupt();
    };

    const onPointerDown = (e: PointerEvent) => {
      const target = e.target;
      if (
        target instanceof Element &&
        target.closest(
          '.term-card button, .term-card input, .term-card a, .term-card [data-interactive="true"]'
        )
      ) {
        awaitingRelease = true;
        setSwipeDemoPaused(true);
        return;
      }
      finishInterrupt();
    };

    const onPointerEnd = () => {
      if (!awaitingRelease) return;
      releaseTimer = window.setTimeout(finishInterrupt, 0);
    };

    const onClick = () => {
      if (!awaitingRelease) return;
      finishInterrupt();
    };

    window.addEventListener('keydown', onKeyDown, { capture: true, passive: true });
    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    window.addEventListener('pointerup', onPointerEnd, { capture: true, passive: true });
    window.addEventListener('pointercancel', onPointerEnd, { capture: true, passive: true });
    window.addEventListener('click', onClick, { capture: true, passive: true });

    return () => {
      if (releaseTimer) window.clearTimeout(releaseTimer);
      window.removeEventListener('keydown', onKeyDown, { capture: true });
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
      window.removeEventListener('pointerup', onPointerEnd, { capture: true });
      window.removeEventListener('pointercancel', onPointerEnd, { capture: true });
      window.removeEventListener('click', onClick, { capture: true });
    };
  }, [swipeDemoEligible]);

  const handleRandomClick = () => {
    if (pendingExitRef.current) return;
    setDiceRolling(true);
    state.pickRandom();
    if (diceTimerRef.current !== null) window.clearTimeout(diceTimerRef.current);
    diceTimerRef.current = window.setTimeout(() => setDiceRolling(false), 550);
  };

  const detailTerm = state.detailTermId ? content.termsById[state.detailTermId] ?? null : null;
  const deckTitle = state.customDeckFilter
    ? state.customDeckFilter === 'saved'
      ? 'KAYDETTİKLERİM'
      : state.customDeckFilter === 'repeat'
        ? 'TEKRAR DESTESİ'
        : 'BİLDİKLERİM'
    : state.mode === 'explore'
      ? 'KEŞİF DESTESİ'
      : 'HATIRLAMA DESTESİ';

  const totalInDeck = state.currentDeckTerms.length;
  const positionText = !state.ready
    ? '— / —'
    : totalInDeck > 0
      ? `${padTwo(Math.min(state.currentDeckIndex + 1, totalInDeck))} / ${padTwo(totalInDeck)}`
      : '00 / 00';
  const notReady = !state.ready;
  const exitingAriaDisabled = isExiting || undefined;

  const logoSrc = `${import.meta.env.BASE_URL}icons/ttt-logo.png`;

  return (
    <>
      <div className="shell">
        <header className="header">
          <button
            type="button"
            className="brand-btn"
            aria-label="Türkçe Tipografi Topluluğu — Keşfet ekranına dön"
            aria-disabled={exitingAriaDisabled}
            onClick={() => {
              if (pendingExitRef.current) return;
              state.setView('discover');
            }}
          >
            <img src={logoSrc} alt="" className="brand-logo" />
            <span className="brand-text">
              Türkçe Tipografi
              <br />
              Topluluğu
            </span>
          </button>

          {state.view === 'discover' ? (
            <h1 className="header-title">Tipografi Oyunu</h1>
          ) : (
            <span className="header-title">Tipografi Oyunu</span>
          )}

          <div className="header-actions">
            <a
              className="header-dictionary-link"
              href={DICTIONARY_URL}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Sözlük — Türkçe Tipografi Sözlüğü (yeni sekmede açılır)"
            >
              <span>Sözlük</span>
              <IconArrowUpRight />
            </a>
          </div>
        </header>

        <main>
          {state.storageWarning && (
            <div className="storage-warning-banner" role="alert">
              <span>
                Tarayıcı depolama alanı kullanılamıyor; ilerlemen sayfa kapanınca kaybolabilir.
              </span>
              <button type="button" onClick={state.dismissStorageWarning}>
                Kapat
              </button>
            </div>
          )}

          {state.view === 'discover' && (
            <section
              className={`discover-view ${state.activeQuiz ? 'is-quiz' : ''}`}
              aria-label="Terim kartları"
            >
              <div className="deck-topline">
                <div className="deck-topline-left">
                  <span>{deckTitle}</span>
                  {state.customDeckFilter && !state.activeQuiz && (
                    <button
                      type="button"
                      className="deck-exit-btn"
                      aria-disabled={exitingAriaDisabled}
                      onClick={() => {
                        if (pendingExitRef.current) return;
                        state.exitCustomDeck();
                      }}
                    >
                      Ana deste
                    </button>
                  )}
                </div>
                <span className="deck-position">{positionText}</span>
              </div>

              {!state.ready ? (
                <div className="deck">
                  <div className="stack stack-back" aria-hidden="true" />
                  <div className="stack stack-middle" aria-hidden="true" />
                  <div className="deck-loading-card" role="status" aria-busy="true" aria-label="Kartlar yükleniyor" />
                </div>
              ) : state.activeQuiz ? (
                <QuizCard
                  quiz={state.activeQuiz}
                  termsById={content.termsById}
                  onAnswer={state.answerQuiz}
                  onAdvance={state.advanceQuiz}
                  onSkip={state.skipQuiz}
                  onStudyWrong={state.studyWrongQuizTerms}
                  onClose={state.closeQuizToDeck}
                />
              ) : state.sessionCompleteMessage ? (
                <div className="deck">
                  <div className="deck-complete-card">
                    <h2>Oturum tamamlandı</h2>
                    <p>{state.sessionCompleteMessage}</p>
                    <button
                      type="button"
                      className="btn-primary"
                      onClick={state.exitCustomDeck}
                    >
                      Ana desteye dön
                    </button>
                    <button
                      type="button"
                      className="btn-secondary"
                      onClick={state.restartMainDeck}
                    >
                      Bu listeyi baştan çalış
                    </button>
                  </div>
                </div>
              ) : state.currentTerm ? (
                <CardDeck
                  term={state.currentTerm}
                  allTermsById={content.termsById}
                  progress={state.progressMap[state.currentTerm.id]}
                  mode={state.mode}
                  isFlipped={state.isFlipped}
                  key={`${state.currentTerm.id}-${state.markDeckCardResetKey}`}
                  externalExit={pendingExit?.dir ?? null}
                  showSwipeDemo={swipeDemoEligible}
                  swipeDemoPaused={swipeDemoPaused}
                  onToggleFlip={() => {
                    if (pendingExitRef.current) return;
                    state.toggleFlip();
                  }}
                  onEvaluate={triggerActionEvaluate}
                  onToggleSave={(id) => {
                    if (pendingExitRef.current) return;
                    state.toggleSave(id);
                  }}
                  onOpenRelated={(id) => {
                    if (pendingExitRef.current) return;
                    state.openTermInDeck(id);
                  }}
                />
              ) : null}

              {!state.activeQuiz && state.showSwipeHint && (
                <p className="sr-only swipe-hint-sr" role="note">
                  Sola kaydır: Tekrar et · Sağa kaydır: Biliyorum · Dokun: Çevir
                </p>
              )}

              {!state.activeQuiz && (
                <>
                  <div className="card-actions">
                    <div className="card-action-slot small-action action-undo">
                      <div className="action-circle-wrap">
                        <button
                          type="button"
                          className="action-circle undo"
                          aria-label="Geri al"
                          disabled={!state.canUndo || notReady}
                          aria-disabled={exitingAriaDisabled}
                          onClick={() => {
                            if (pendingExitRef.current) return;
                            state.undo();
                          }}
                        >
                          <IconRepeat />
                        </button>
                      </div>
                      <span>Geri al</span>
                    </div>

                    <div className="card-action-slot action-repeat">
                      <div className="action-circle-wrap">
                        <button
                          type="button"
                          className="action-circle repeat"
                          aria-label="Tekrar et"
                          disabled={!state.currentTerm || notReady}
                          aria-disabled={exitingAriaDisabled}
                          onClick={() => triggerActionEvaluate('repeat')}
                        >
                          <IconArrowLeft />
                        </button>
                      </div>
                      <span>Tekrar et</span>
                    </div>

                    <div className="card-action-slot action-flip">
                      <div className="action-circle-wrap">
                        <button
                          type="button"
                          className="action-circle flip"
                          aria-label="Çevir"
                          disabled={!state.currentTerm || notReady}
                          aria-disabled={exitingAriaDisabled}
                          onClick={() => {
                            if (pendingExitRef.current) return;
                            state.toggleFlip();
                          }}
                        >
                          <IconFlip />
                        </button>
                      </div>
                      <span>Çevir</span>
                    </div>

                    <div className="card-action-slot action-know">
                      <div className="action-circle-wrap">
                        <button
                          type="button"
                          className="action-circle know"
                          aria-label="Biliyorum"
                          disabled={!state.currentTerm || notReady}
                          aria-disabled={exitingAriaDisabled}
                          onClick={() => triggerActionEvaluate('know')}
                        >
                          <IconArrowRight />
                        </button>
                      </div>
                      <span>Biliyorum</span>
                    </div>

                    <div className="card-action-slot small-action action-random">
                      <div className="action-circle-wrap">
                        <button
                          type="button"
                          className={`action-circle random ${diceRolling ? 'rolling' : ''}`}
                          aria-label="Rastgele"
                          disabled={notReady || Boolean(state.sessionCompleteMessage) || state.currentDeckTerms.length <= 1}
                          aria-disabled={exitingAriaDisabled}
                          onClick={handleRandomClick}
                        >
                          <IconDice />
                        </button>
                      </div>
                      <span>Rastgele</span>
                    </div>
                  </div>

                  <div className="bottom-mode-bar">
                    <div className="mode-switch" role="group" aria-label="Kart modu">
                      <button
                        type="button"
                        className={state.mode === 'explore' ? 'active' : ''}
                        aria-pressed={state.mode === 'explore'}
                        disabled={notReady}
                        aria-disabled={exitingAriaDisabled}
                        onClick={() => {
                          if (pendingExitRef.current) return;
                          state.setMode('explore');
                        }}
                      >
                        Keşfet
                      </button>
                      <button
                        type="button"
                        className={state.mode === 'study' ? 'active' : ''}
                        aria-pressed={state.mode === 'study'}
                        disabled={notReady}
                        aria-disabled={exitingAriaDisabled}
                        onClick={() => {
                          if (pendingExitRef.current) return;
                          state.setMode('study');
                        }}
                      >
                        Hatırla
                      </button>
                    </div>
                  </div>
                </>
              )}
            </section>
          )}

          {state.view === 'collection' && (
            <CollectionView
              terms={content.terms}
              progressMap={state.progressMap}
              todayKey={state.todayKey}
              onStartDeck={state.startCustomDeck}
              onOpenDetail={state.openDetail}
              onToggleSave={state.toggleSave}
            />
          )}

          {state.view === 'progress' && (
            <ProgressView
              totalTerms={content.terms.length}
              todayEvaluatedCount={state.todayEvaluatedCount}
              evaluatedUniqueCount={state.evaluatedUniqueCount}
              knownCount={state.knownCount}
              verifiedCount={state.verifiedCount}
              dueCount={state.dueCount}
              repeatCount={state.repeatCount}
              savedCount={state.savedCount}
              quizAccuracy={state.quizAccuracy}
              stats={state.stats}
              onShare={() => setShareDialog('progress')}
              onResetProgress={state.resetProgress}
            />
          )}
        </main>
      </div>

      <nav className="bottom-nav" aria-label="Ana gezinme">
        <button
          type="button"
          className={state.view === 'discover' ? 'active' : ''}
          aria-current={state.view === 'discover' ? 'page' : undefined}
          disabled={notReady}
          aria-disabled={exitingAriaDisabled}
          onClick={() => {
            if (pendingExitRef.current) return;
            state.setView('discover');
          }}
        >
          <IconSpark />
          <span>Keşfet</span>
        </button>
        <button
          type="button"
          className={state.view === 'collection' ? 'active' : ''}
          aria-current={state.view === 'collection' ? 'page' : undefined}
          disabled={notReady}
          aria-disabled={exitingAriaDisabled}
          onClick={() => {
            if (pendingExitRef.current) return;
            state.setView('collection');
          }}
        >
          <IconCards />
          <span>Destem</span>
        </button>
        <button
          type="button"
          className={state.view === 'progress' ? 'active' : ''}
          aria-current={state.view === 'progress' ? 'page' : undefined}
          disabled={notReady}
          aria-disabled={exitingAriaDisabled}
          onClick={() => {
            if (pendingExitRef.current) return;
            state.setView('progress');
          }}
        >
          <IconChart />
          <span>Çetele</span>
        </button>
      </nav>

      <div
        className={`toast ${state.toast ? 'is-visible' : ''}`}
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {state.toast ?? ''}
      </div>

      {shareDialog && (
        <ShareResultDialog
          celebrate={shareDialog === 'celebration'}
          score={{
            discovered: state.evaluatedUniqueCount,
            total: content.terms.length,
            accuracy: state.quizAccuracy,
            correct: state.stats.quizCorrectCount,
            answered: state.stats.quizAnsweredCount,
          }}
          onClose={() => setShareDialog(null)}
        />
      )}

      {swUpdateFn && !state.activeQuiz && !shareDialog && (
        <div className="sw-banner" role="status">
          <span>Yeni sürüm hazır. İlerlemen korunur.</span>
          <button type="button" onClick={() => swUpdateFn()}>
            Güncelle
          </button>
        </div>
      )}

      <TermDetailSheet
        term={detailTerm}
        allTermsById={content.termsById}
        progress={detailTerm ? state.progressMap[detailTerm.id] : undefined}
        onClose={state.closeDetail}
        onToggleSave={state.toggleSave}
        onOpenTermInDeck={(id) => state.openTermInDeck(id)}
        onOpenDetail={state.openDetail}
      />
    </>
  );
}
