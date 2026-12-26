import {
  useEffect,
  useRef,
  useState,
  type AnimationEvent as ReactAnimationEvent,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { DeckMode, Term, TermProgress } from '../types';
import { categoryColor } from '../utils/colors';
import {
  fallbackMaskTermName,
  hasDistinctNote as checkDistinctNote,
  shouldHideStudyCategoryTag,
} from '../utils/termText';
import { DefinitionText } from './DefinitionText';
import { IconSave } from './Icons';
import { SpecimenControl, SpecimenStage, type SpecimenState } from './specimens/SpecimenStage';

interface CardDeckProps {
  term: Term;
  allTermsById: Record<string, Term>;
  progress: TermProgress | undefined;
  mode: DeckMode;
  isFlipped: boolean;
  resetKey: number;
  onToggleFlip: () => void;
  onEvaluate: (action: 'know' | 'repeat') => void;
  onToggleSave: (termId: string) => void;
  onOpenRelated: (termId: string) => void;
  externalExit?: 'left' | 'right' | null;
  showSwipeDemo?: boolean;
  swipeDemoPaused?: boolean;
}

const DOUBLE_TAP_GUARD_MS = 220;
const SWIPE_DEMO_INITIAL_DELAY_MS = 800;
const SWIPE_DEMO_DURATION_MS = 2200;
const SWIPE_DEMO_REPEAT_DELAY_MS = 5000;

export function CardDeck({
  term,
  allTermsById,
  progress,
  mode,
  isFlipped,
  resetKey,
  onToggleFlip,
  onEvaluate,
  onToggleSave,
  onOpenRelated,
  externalExit = null,
  showSwipeDemo = false,
  swipeDemoPaused = false,
}: CardDeckProps) {
  const cardRef = useRef<HTMLElement | null>(null);
  const backBodyRef = useRef<HTMLDivElement | null>(null);
  const studyDefRef = useRef<HTMLParagraphElement | null>(null);
  const pointerState = useRef<{
    active: boolean;
    pointerId: number;
    startX: number;
    startY: number;
    dx: number;
    dy: number;
    lockedAxis: 'none' | 'x' | 'y';
    moved: boolean;
  }>({
    active: false,
    pointerId: -1,
    startX: 0,
    startY: 0,
    dx: 0,
    dy: 0,
    lockedAxis: 'none',
    moved: false,
  });

  const lastTapTimeRef = useRef(0);
  const cleanupWindowPointerRef = useRef<(() => void) | null>(null);
  const externalExitRef = useRef(externalExit);
  externalExitRef.current = externalExit;
  const onEvaluateRef = useRef(onEvaluate);
  onEvaluateRef.current = onEvaluate;
  const onToggleFlipRef = useRef(onToggleFlip);
  onToggleFlipRef.current = onToggleFlip;
  const demoCompletedRef = useRef(false);

  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [enterKey, setEnterKey] = useState(0);
  const [enterAnimDone, setEnterAnimDone] = useState(false);
  const [demoPhase, setDemoPhase] = useState<'idle' | 'playing' | 'waiting' | 'done'>('idle');
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });
  const [backCanScrollDown, setBackCanScrollDown] = useState(false);
  const [studyCanScrollDown, setStudyCanScrollDown] = useState(false);

  // Etkileşimli örnek durumları (kontrol tanımın altında yer aldığı için burada tutulur)
  const [kerning, setKerning] = useState(
    term.interaction.type === 'kerning' ? term.interaction.initial : -16
  );
  const [kerningInteracted, setKerningInteracted] = useState(false);
  const [tracking, setTracking] = useState(
    term.interaction.type === 'tracking' ? term.interaction.initial : 0
  );
  const [leading, setLeading] = useState(
    term.interaction.type === 'leading' ? term.interaction.initial : 1.35
  );
  const [weight, setWeight] = useState(
    term.interaction.type === 'variable' ? term.interaction.initial : 650
  );
  const [metricsFocus, setMetricsFocus] = useState<'baseline' | 'xheight' | 'both'>('both');
  const [anatomySelectedId, setAnatomySelectedId] = useState<string | null>(
    term.interaction.type === 'anatomy' ? term.interaction.hotspots[0]?.id ?? null : null
  );
  const [alignment, setAlignment] = useState<'left' | 'center' | 'right' | 'justify'>('left');

  useEffect(() => {
    setDragOffset(0);
    setIsDragging(false);
    setEnterKey((k) => k + 1);
    setEnterAnimDone(false);
    setKerning(term.interaction.type === 'kerning' ? term.interaction.initial : -16);
    setKerningInteracted(false);
    setTracking(term.interaction.type === 'tracking' ? term.interaction.initial : 0);
    setLeading(term.interaction.type === 'leading' ? term.interaction.initial : 1.35);
    setWeight(term.interaction.type === 'variable' ? term.interaction.initial : 650);
    setMetricsFocus('both');
    setAnatomySelectedId(
      term.interaction.type === 'anatomy' ? term.interaction.hotspots[0]?.id ?? null : null
    );
    setAlignment('left');
  }, [term.id, term.interaction, resetKey]);

  useEffect(() => {
    if (enterAnimDone) return;
    const timer = window.setTimeout(() => setEnterAnimDone(true), 480);
    return () => window.clearTimeout(timer);
  }, [enterKey, enterAnimDone]);

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches);
    setPrefersReducedMotion(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (
      !showSwipeDemo ||
      prefersReducedMotion ||
      isDragging ||
      externalExit ||
      demoCompletedRef.current
    ) {
      setDemoPhase(demoCompletedRef.current ? 'done' : 'idle');
      return;
    }

    const timers: number[] = [];
    const schedule = (fn: () => void, ms: number) => {
      timers.push(window.setTimeout(fn, ms));
    };

    const t1Start = SWIPE_DEMO_INITIAL_DELAY_MS;
    const t1End = t1Start + SWIPE_DEMO_DURATION_MS;
    const t2Start = t1End + SWIPE_DEMO_REPEAT_DELAY_MS;
    const t2End = t2Start + SWIPE_DEMO_DURATION_MS;

    setDemoPhase('idle');
    schedule(() => setDemoPhase('playing'), t1Start);
    schedule(() => setDemoPhase('waiting'), t1End);
    schedule(() => setDemoPhase('playing'), t2Start);
    schedule(() => {
      demoCompletedRef.current = true;
      setDemoPhase('done');
    }, t2End);

    return () => {
      timers.forEach((id) => window.clearTimeout(id));
    };
  }, [showSwipeDemo, prefersReducedMotion, isDragging, externalExit]);

  useEffect(() => {
    return () => {
      cleanupWindowPointerRef.current?.();
      cleanupWindowPointerRef.current = null;
    };
  }, []);

  const specimenState: SpecimenState = {
    kerning,
    setKerning,
    kerningInteracted,
    setKerningInteracted,
    tracking,
    setTracking,
    leading,
    setLeading,
    weight,
    setWeight,
    metricsFocus,
    setMetricsFocus,
    anatomySelectedId,
    setAnatomySelectedId,
    alignment,
    setAlignment,
  };

  const isInteractiveTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest('button, input, textarea, select, a, label, [data-interactive="true"]')
    );
  };

  const finishPointerCore = (
    pointerId: number,
    clientX: number,
    clientY: number,
    target: EventTarget | null,
    cancelled: boolean
  ) => {
    const st = pointerState.current;
    if (!st.active || st.pointerId !== pointerId) return;

    const wasHorizontal = st.lockedAxis === 'x';
    const dx = st.moved ? st.dx : clientX - st.startX;
    const dy = st.moved ? st.dy : clientY - st.startY;
    const wasTap = !st.moved && !cancelled && Math.abs(dx) < 8 && Math.abs(dy) < 8;

    st.active = false;
    st.lockedAxis = 'none';
    setIsDragging(false);
    cleanupWindowPointerRef.current?.();
    cleanupWindowPointerRef.current = null;

    if (wasHorizontal && !cancelled && !externalExitRef.current) {
      const cardWidth = cardRef.current?.offsetWidth ?? 358;
      const threshold = Math.min(cardWidth * 0.23, 90);
      if (Math.abs(dx) >= threshold) {
        onEvaluateRef.current(dx > 0 ? 'know' : 'repeat');
        return;
      }
    }

    setDragOffset(0);

    if (wasTap && !externalExitRef.current && !isInteractiveTarget(target)) {
      const now = Date.now();
      if (now - lastTapTimeRef.current > DOUBLE_TAP_GUARD_MS) {
        lastTapTimeRef.current = now;
        onToggleFlipRef.current();
      }
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (externalExit || e.button > 0) return;
    if (isInteractiveTarget(e.target)) return;

    cleanupWindowPointerRef.current?.();

    pointerState.current = {
      active: true,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      dx: 0,
      dy: 0,
      lockedAxis: 'none',
      moved: false,
    };
    setIsDragging(false);

    const onWinUp = (ev: PointerEvent) => {
      finishPointerCore(ev.pointerId, ev.clientX, ev.clientY, ev.target, false);
    };
    const onWinCancel = (ev: PointerEvent) => {
      finishPointerCore(ev.pointerId, ev.clientX, ev.clientY, ev.target, true);
    };
    window.addEventListener('pointerup', onWinUp);
    window.addEventListener('pointercancel', onWinCancel);
    cleanupWindowPointerRef.current = () => {
      window.removeEventListener('pointerup', onWinUp);
      window.removeEventListener('pointercancel', onWinCancel);
    };
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const st = pointerState.current;
    if (!st.active || st.pointerId !== e.pointerId || externalExit) return;

    const dx = e.clientX - st.startX;
    const dy = e.clientY - st.startY;
    st.dx = dx;
    st.dy = dy;

    if (st.lockedAxis === 'none') {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      if (Math.abs(dx) > Math.abs(dy) * 1.15) {
        st.lockedAxis = 'x';
        st.moved = true;
        setIsDragging(true);
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Pointer capture desteklenmiyorsa devam et
        }
      } else {
        st.lockedAxis = 'y';
        st.moved = true;
        return;
      }
    }

    if (st.lockedAxis === 'x') {
      setDragOffset(dx);
    }
  };

  const finishPointer = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    finishPointerCore(e.pointerId, e.clientX, e.clientY, e.target, cancelled);
  };

  useEffect(() => {
    const updateScrollHints = () => {
      const bb = backBodyRef.current;
      if (bb) {
        setBackCanScrollDown(bb.scrollHeight - bb.scrollTop - bb.clientHeight > 4);
      } else {
        setBackCanScrollDown(false);
      }
      const sd = studyDefRef.current;
      if (sd) {
        setStudyCanScrollDown(sd.scrollHeight - sd.scrollTop - sd.clientHeight > 4);
      } else {
        setStudyCanScrollDown(false);
      }
    };

    if (backBodyRef.current) backBodyRef.current.scrollTop = 0;
    if (studyDefRef.current) studyDefRef.current.scrollTop = 0;
    updateScrollHints();

    const raf = window.requestAnimationFrame(updateScrollHints);
    const ro =
      typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updateScrollHints) : null;
    if (ro) {
      if (backBodyRef.current) ro.observe(backBodyRef.current);
      if (studyDefRef.current) ro.observe(studyDefRef.current);
    }
    return () => {
      window.cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, [term.id, mode, isFlipped, enterKey]);

  const cardBg = categoryColor(term.category);
  const rotation = dragOffset * 0.045;
  const thresholdPx = Math.min((cardRef.current?.offsetWidth ?? 358) * 0.23, 90);
  const rightStampOpacity = dragOffset > 0 ? Math.min(dragOffset / thresholdPx, 1) : 0;
  const leftStampOpacity = dragOffset < 0 ? Math.min(Math.abs(dragOffset) / thresholdPx, 1) : 0;

  const isLongTitle = term.name.length > 14;
  const isDenseNote = term.note.length > 110;
  const trimmedDef = term.definition.trim();
  const hasDistinctNote = checkDistinctNote(term);
  const saved = Boolean(progress?.saved);
  const relatedTerms = term.related
    .map((id) => allTermsById[id])
    .filter((t): t is Term => Boolean(t));

  const cardStyle: CSSProperties = {
    ['--card' as string]: cardBg,
    transform:
      externalExit === null && dragOffset !== 0
        ? `translateX(${dragOffset}px) rotate(${rotation}deg)`
        : undefined,
  };

  const isDemoPlaying = Boolean(
    showSwipeDemo && !prefersReducedMotion && !isDragging && !externalExit && demoPhase === 'playing'
  );
  const isDemoStatic = Boolean(
    showSwipeDemo && prefersReducedMotion && !isDragging && !externalExit
  );
  const swipeDemoAttr = isDemoStatic
    ? 'static'
    : isDemoPlaying
      ? 'playing'
      : showSwipeDemo
        ? demoPhase
        : 'off';
  const manageStampViaCss = isDemoPlaying || isDemoStatic;

  const cardClasses = [
    'term-card',
    isFlipped ? 'flipped' : '',
    isDragging ? 'dragging' : '',
    externalExit === 'right' ? 'exit-right' : '',
    externalExit === 'left' ? 'exit-left' : '',
    !isDragging && !externalExit && enterKey > 0 && !enterAnimDone && !isDemoPlaying
      ? 'card-enter'
      : '',
    isDemoPlaying ? 'swipe-demo-playing' : '',
    isDemoPlaying && swipeDemoPaused ? 'swipe-demo-paused' : '',
    isDemoStatic ? 'swipe-demo-static' : '',
  ]
    .filter(Boolean)
    .join(' ');

  const handleCardAnimationEnd = (e: ReactAnimationEvent<HTMLElement>) => {
    if (e.target === e.currentTarget && e.animationName === 'card-enter') {
      setEnterAnimDone(true);
    }
  };

  return (
    <div className="deck">
      <div className="stack stack-back" aria-hidden="true" />
      <div className="stack stack-middle" aria-hidden="true" />

      <article
        key={`${term.id}-${enterKey}`}
        ref={cardRef}
        className={cardClasses}
        style={cardStyle}
        data-swipe-demo={swipeDemoAttr}
        tabIndex={0}
        aria-label={
          mode === 'study' && !isFlipped
            ? 'Hatırlama kartı. Cevabı görmek için Boşluk, biliyorum için sağ ok, tekrar etmek için sol ok.'
            : `${term.name} terim kartı. Çevirmek için Boşluk, biliyorum için sağ ok, tekrar etmek için sol ok.`
        }
        onAnimationEnd={handleCardAnimationEnd}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={(e) => finishPointer(e, false)}
        onPointerCancel={(e) => finishPointer(e, true)}
      >
        <div className="card-inner">
          {/* Ön Yüz */}
          <div
            className="card-face card-front"
            aria-hidden={isFlipped}
            inert={isFlipped ? true : undefined}
          >
            <div className="card-meta">
              {mode === 'study' && shouldHideStudyCategoryTag(term) ? (
                <span aria-hidden="true" />
              ) : (
                <span className="category-tag">{term.category}</span>
              )}
              <div className="card-tools">
                <button
                  type="button"
                  className={`bookmark-btn ${saved ? 'saved' : ''}`}
                  aria-label={saved ? 'Kayıtlardan çıkar' : 'Desteme kaydet'}
                  aria-pressed={saved}
                  aria-disabled={Boolean(externalExit) || undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (externalExit) return;
                    onToggleSave(term.id);
                  }}
                >
                  <span className="bookmark-btn-inner">
                    <IconSave />
                  </span>
                </button>
              </div>
            </div>

            <SpecimenStage term={term} mode={mode} state={specimenState} />

            {mode === 'explore' ? (
              <>
                <h2 className={`term-title ${isLongTitle ? 'long' : ''}`}>{term.name}</h2>
                <p className="term-en" lang="en">{term.en}</p>
              </>
            ) : (
              <>
                <p className="study-question">Bu hangi tipografi terimi?</p>
                <div className="study-definition-wrap">
                  <p
                    ref={studyDefRef}
                    className="term-definition study-definition"
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      setStudyCanScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
                    }}
                  >
                    <DefinitionText
                      text={term.maskedCard ?? fallbackMaskTermName(term.card, term.name)}
                    />
                  </p>
                  {studyCanScrollDown && (
                    <div className="study-scroll-hint" aria-hidden="true">
                      <span>↓</span>
                    </div>
                  )}
                </div>
              </>
            )}

            <SpecimenControl term={term} mode={mode} state={specimenState} />
          </div>

          {/* Arka Yüz */}
          <div
            className="card-face card-back"
            aria-hidden={!isFlipped}
            inert={!isFlipped ? true : undefined}
          >
            <span className="category-tag">
              {mode === 'study' ? 'YANIT' : term.category}
            </span>
            <h2 className={`term-title ${isLongTitle ? 'long' : ''}`}>{term.name}</h2>
            <p className="term-en" lang="en">{term.en}</p>

            <div className="back-body-wrap">
              <div
                ref={backBodyRef}
                className="back-body"
                onScroll={(e) => {
                  const el = e.currentTarget;
                  setBackCanScrollDown(el.scrollHeight - el.scrollTop - el.clientHeight > 4);
                }}
              >
                {mode === 'explore' ? (
                  <>
                    <p className="back-heading">TANIM</p>
                    <p className={`back-definition ${trimmedDef.length > 150 ? 'dense' : ''}`}>
                      <DefinitionText text={term.definition} />
                    </p>
                    {hasDistinctNote && (
                      <div className="back-tip-box">
                        <span>AKLINDA KALSIN</span>
                        <p><DefinitionText text={term.note} /></p>
                      </div>
                    )}
                  </>
                ) : hasDistinctNote ? (
                  <>
                    <p className="back-heading">AKLINDA KALSIN</p>
                    <p className={`back-note ${isDenseNote ? 'dense' : ''}`}>
                      <DefinitionText text={term.note} />
                    </p>
                  </>
                ) : (
                  <>
                    <p className="back-heading">TANIM</p>
                    <p className={`back-definition ${trimmedDef.length > 150 ? 'dense' : ''}`}>
                      <DefinitionText text={term.definition} />
                    </p>
                  </>
                )}
              </div>
              {backCanScrollDown && (
                <div className="back-scroll-hint" aria-hidden="true">
                  <span>↓</span>
                </div>
              )}
            </div>

            {relatedTerms.length > 0 && (
              <div className="card-related">
                {relatedTerms.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    aria-disabled={Boolean(externalExit) || undefined}
                    onClick={(e) => {
                      e.stopPropagation();
                      if (externalExit) return;
                      onOpenRelated(rel.id);
                    }}
                  >
                    {rel.name} ↗
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div
          className="swipe-stamp stamp-left"
          aria-hidden="true"
          style={manageStampViaCss ? undefined : { opacity: leftStampOpacity }}
        >
          {isDemoStatic ? '← TEKRAR ET' : 'TEKRAR ET'}
        </div>
        <div
          className="swipe-stamp stamp-right"
          aria-hidden="true"
          style={manageStampViaCss ? undefined : { opacity: rightStampOpacity }}
        >
          {isDemoStatic ? 'BİLİYORUM →' : 'BİLİYORUM'}
        </div>
      </article>
    </div>
  );
}
