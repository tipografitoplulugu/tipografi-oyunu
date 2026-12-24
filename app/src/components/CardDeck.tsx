import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import type { DeckMode, Term, TermProgress } from '../types';
import { categoryColor } from '../utils/colors';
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
}

const EXIT_DURATION_MS = 310;
const DOUBLE_TAP_GUARD_MS = 220;

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function turkishCaseInsensitivePattern(candidate: string): string {
  return Array.from(candidate)
    .map((ch) => {
      const upper = ch.toLocaleUpperCase('tr');
      const lower = ch.toLocaleLowerCase('tr');
      if (upper === lower) return escapeRegExp(ch);
      return `[${escapeRegExp(lower)}${escapeRegExp(upper)}]`;
    })
    .join('');
}

function maskTermName(text: string, termName: string): string {
  const candidates = new Set<string>();
  const trimmed = termName.trim();
  if (trimmed) candidates.add(trimmed);

  const withoutParens = trimmed.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (withoutParens && withoutParens.length >= 2) {
    candidates.add(withoutParens);
  }

  const parenMatch = trimmed.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const inside = parenMatch[1].trim();
    if (inside.length >= 3) candidates.add(inside);
  }

  let result = text;
  const sorted = Array.from(candidates).sort((a, b) => b.length - a.length);
  for (const candidate of sorted) {
    const pattern = turkishCaseInsensitivePattern(candidate);
    const re = new RegExp(`(?<![A-Za-zÇĞİÖŞÜçğıöşü])${pattern}`, 'gu');
    result = result.replace(re, '____');
  }
  return result;
}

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
}: CardDeckProps) {
  const cardRef = useRef<HTMLElement | null>(null);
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
  const exitTimerRef = useRef<number | null>(null);

  const [dragOffset, setDragOffset] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [exitDir, setExitDir] = useState<'left' | 'right' | null>(null);
  const [enterKey, setEnterKey] = useState(0);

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
    setExitDir(null);
    setEnterKey((k) => k + 1);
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

  useEffect(() => {
    if (externalExit) {
      setExitDir(externalExit);
    }
  }, [externalExit]);

  useEffect(() => {
    return () => {
      if (exitTimerRef.current) {
        window.clearTimeout(exitTimerRef.current);
      }
    };
  }, []);

  const triggerExit = useCallback(
    (dir: 'left' | 'right') => {
      if (exitDir) return;
      setExitDir(dir);
      exitTimerRef.current = window.setTimeout(() => {
        onEvaluate(dir === 'right' ? 'know' : 'repeat');
        setExitDir(null);
        setDragOffset(0);
      }, EXIT_DURATION_MS);
    },
    [exitDir, onEvaluate]
  );

  const isInteractiveTarget = (target: EventTarget | null): boolean => {
    if (!(target instanceof Element)) return false;
    return Boolean(
      target.closest('button, input, textarea, select, a, label, [data-interactive="true"]')
    );
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (exitDir || e.button > 0) return;
    if (isInteractiveTarget(e.target)) return;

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
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const st = pointerState.current;
    if (!st.active || st.pointerId !== e.pointerId) return;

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
        return;
      }
    }

    if (st.lockedAxis === 'x') {
      setDragOffset(dx);
    }
  };

  const finishPointer = (e: ReactPointerEvent<HTMLElement>, cancelled: boolean) => {
    const st = pointerState.current;
    if (!st.active || st.pointerId !== e.pointerId) return;

    const wasHorizontal = st.lockedAxis === 'x';
    const dx = st.dx;
    const wasTap = !st.moved && !cancelled && Math.abs(dx) < 8 && Math.abs(st.dy) < 8;

    st.active = false;
    st.lockedAxis = 'none';
    setIsDragging(false);

    if (wasHorizontal && !cancelled) {
      const cardWidth = cardRef.current?.offsetWidth ?? 358;
      const threshold = Math.min(cardWidth * 0.23, 90);
      if (Math.abs(dx) >= threshold) {
        triggerExit(dx > 0 ? 'right' : 'left');
        return;
      }
    }

    setDragOffset(0);

    if (wasTap && !isInteractiveTarget(e.target)) {
      const now = Date.now();
      if (now - lastTapTimeRef.current > DOUBLE_TAP_GUARD_MS) {
        lastTapTimeRef.current = now;
        onToggleFlip();
      }
    }
  };

  const cardBg = categoryColor(term.category);
  const rotation = dragOffset * 0.045;
  const thresholdPx = Math.min((cardRef.current?.offsetWidth ?? 358) * 0.23, 90);
  const rightStampOpacity = dragOffset > 0 ? Math.min(dragOffset / thresholdPx, 1) : 0;
  const leftStampOpacity = dragOffset < 0 ? Math.min(Math.abs(dragOffset) / thresholdPx, 1) : 0;

  const isLongTitle = term.name.length > 14;
  const isDenseNote = term.note.length > 110;
  const trimmedDef = term.definition.trim();
  const trimmedCard = term.card.trim();
  const trimmedNote = term.note.trim();
  const hasDistinctNote =
    trimmedNote.length > 0 &&
    trimmedNote !== trimmedDef &&
    trimmedNote !== trimmedCard &&
    !trimmedDef.includes(trimmedNote);
  const saved = Boolean(progress?.saved);
  const relatedTerms = term.related
    .map((id) => allTermsById[id])
    .filter((t): t is Term => Boolean(t));

  const cardStyle: CSSProperties = {
    ['--card' as string]: cardBg,
    transform:
      exitDir === null && dragOffset !== 0
        ? `translateX(${dragOffset}px) rotate(${rotation}deg)`
        : undefined,
  };

  const cardClasses = [
    'term-card',
    isFlipped ? 'flipped' : '',
    isDragging ? 'dragging' : '',
    exitDir === 'right' ? 'exit-right' : '',
    exitDir === 'left' ? 'exit-left' : '',
    !isDragging && !exitDir && enterKey > 0 ? 'card-enter' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className="deck">
      <div className="stack stack-back" aria-hidden="true" />
      <div className="stack stack-middle" aria-hidden="true" />

      <article
        key={`${term.id}-${enterKey}`}
        ref={cardRef}
        className={cardClasses}
        style={cardStyle}
        tabIndex={0}
        aria-label={
          mode === 'study' && !isFlipped
            ? 'Hatırlama kartı. Cevabı görmek için Boşluk, biliyorum için sağ ok, tekrar etmek için sol ok.'
            : `${term.name} terim kartı. Çevirmek için Boşluk, biliyorum için sağ ok, tekrar etmek için sol ok.`
        }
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
              <span className="category-tag">{term.category}</span>
              <div className="card-tools">
                <button
                  type="button"
                  className={`bookmark-btn ${saved ? 'saved' : ''}`}
                  aria-label={saved ? 'Kayıtlardan çıkar' : 'Desteme kaydet'}
                  aria-pressed={saved}
                  onClick={(e) => {
                    e.stopPropagation();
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
                <p className="term-en">{term.en}</p>
              </>
            ) : (
              <>
                <p className="study-question">Bu hangi tipografi terimi?</p>
                <p className="term-definition study-definition" data-interactive="true">
                  {maskTermName(term.card, term.name)}
                </p>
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
            <p className="term-en">{term.en}</p>

            <div className="back-body" data-interactive="true">
              {mode === 'explore' ? (
                <>
                  <p className="back-heading">TANIM</p>
                  <p className={`back-definition ${trimmedDef.length > 150 ? 'dense' : ''}`}>
                    {term.definition}
                  </p>
                  {hasDistinctNote && (
                    <div className="back-tip-box">
                      <span>AKLINDA KALSIN</span>
                      <p>{term.note}</p>
                    </div>
                  )}
                </>
              ) : hasDistinctNote ? (
                <>
                  <p className="back-heading">AKLINDA KALSIN</p>
                  <p className={`back-note ${isDenseNote ? 'dense' : ''}`}>{term.note}</p>
                </>
              ) : (
                <>
                  <p className="back-heading">TANIM</p>
                  <p className={`back-definition ${trimmedDef.length > 150 ? 'dense' : ''}`}>
                    {term.definition}
                  </p>
                </>
              )}
            </div>

            {relatedTerms.length > 0 && (
              <div className="card-related">
                {relatedTerms.map((rel) => (
                  <button
                    key={rel.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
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

        <div className="swipe-stamp stamp-left" style={{ opacity: leftStampOpacity }}>
          TEKRAR ET
        </div>
        <div className="swipe-stamp stamp-right" style={{ opacity: rightStampOpacity }}>
          BİLİYORUM
        </div>
      </article>
    </div>
  );
}
