import { useEffect, useRef, type CSSProperties } from 'react';
import type { ActiveQuizState, Term, VisualOption, VisualQuestion } from '../types';
import { categoryColor } from '../utils/colors';
import { measureFontMetrics } from '../utils/fontMetrics';

interface QuizCardProps {
  quiz: ActiveQuizState;
  termsById: Record<string, Term>;
  onAnswer: (optionId: string) => void;
  onAdvance: () => void;
  onSkip: () => void;
  onStudyWrong: () => void;
  onClose: () => void;
}

function describeVisualOption(
  question: VisualQuestion,
  option: VisualOption,
  idx: number
): string {
  const prefix = option.text ? `${option.text} — ` : question.referenceText ? `${question.referenceText} — ` : `Seçenek ${idx + 1} — `;
  switch (option.variant) {
    case 'kerning-av': {
      const px = option.kerningPx ?? -5;
      return `${prefix}A ve V harfleri arasında ${px > 0 ? `+${px}` : px} piksel uyumlama`;
    }
    case 'tracking-all': {
      const px = option.trackingPx ?? 8;
      return `${prefix}Tüm harfler arasında ${px > 0 ? `+${px}` : px} piksel döşeme`;
    }
    case 'leading-tight':
    case 'leading-open': {
      const linesPrefix = question.referenceLines?.length
        ? `${question.referenceLines.join(' ')} — `
        : prefix;
      return `${linesPrefix}Satır aralığı ${option.leading ?? 1.35}`;
    }
    case 'weight-light':
    case 'weight-heavy':
      return `${prefix}Yazı ağırlığı ${option.weight ?? 400}`;
    case 'align-left':
      return `${prefix}Sola hizalı paragraf`;
    case 'align-justify':
      return `${prefix}İki yana yaslı paragraf`;
    case 'baseline-on':
      return `${prefix}Taban hattı çizgisi işaretli`;
    case 'xheight-on':
      return `${prefix}x-yüksekliği çizgisi işaretli`;
    case 'ascender-mark':
      return `${option.text ?? 'b'} — Çıkış bölgesi işaretli`;
    case 'descender-mark':
      return `${option.text ?? 'p'} — İniş bölgesi işaretli`;
    case 'em-dash':
      return `2024–2026 — Orta tire (–) kullanımı`;
    case 'hyphen-dash':
      return `2024-2026 — Kısa tire (-) kullanımı`;
    default:
      return `${prefix}Seçenek ${idx + 1}`;
  }
}

function renderVisualSpecimen(
  question: VisualQuestion,
  option: VisualOption | null,
  showHighlight: boolean
) {
  const variant = option?.variant;
  const text = question.referenceText;

  // TAVAN / kerning vs tracking görsel karşılaştırma (yazı tipinin kendi kern tablosunu koru)
  if (
    variant === 'kerning-av' ||
    variant === 'tracking-all' ||
    (!option && (question.termId === 'harf-dosemesi' || question.termId === 'uyumlama'))
  ) {
    if (variant === 'tracking-all') {
      const trackingPx = option?.trackingPx ?? 8;
      return (
        <span
          className={`visual-specimen-word ${showHighlight ? 'visual-gap-mark' : ''}`}
          style={{
            letterSpacing: `${trackingPx}px`,
          }}
        >
          {text}
        </span>
      );
    }

    if (variant === 'kerning-av') {
      const kerningPx = option?.kerningPx ?? -5;
      const avIdx = text.indexOf('AV');
      const splitIdx = avIdx >= 0 ? avIdx + 1 : 1;
      const before = text.slice(0, splitIdx);
      const after = text.slice(splitIdx);
      return (
        <span className="visual-specimen-word">
          {showHighlight && avIdx >= 0 ? (
            <>
              {text.slice(0, avIdx)}
              <span className="visual-gap-mark">A</span>
              <span
                className="visual-gap-mark"
                style={{ position: 'relative', left: `${kerningPx}px` }}
              >
                V
              </span>
              <span style={{ position: 'relative', left: `${kerningPx}px` }}>
                {text.slice(avIdx + 2)}
              </span>
            </>
          ) : (
            <>
              {before}
              <span style={{ position: 'relative', left: `${kerningPx}px` }}>{after}</span>
            </>
          )}
        </span>
      );
    }

    return <span className="visual-specimen-word">{text}</span>;
  }

  // Satırlama karşılaştırma
  if (variant === 'leading-tight' || variant === 'leading-open' || (!option && question.referenceLines)) {
    const lines = question.referenceLines ?? ['İlk satır burada', 'İkinci satır altta'];
    const leading = option?.leading ?? 1.35;
    return (
      <div className="visual-specimen-paragraph" style={{ fontSize: '15px', fontWeight: 620 }}>
        {lines.map((line, i) => (
          <div
            key={i}
            style={{
              lineHeight: leading,
              borderBottom: showHighlight ? '1px dashed #ef6847' : '1px solid transparent',
            }}
          >
            {line}
          </div>
        ))}
      </div>
    );
  }

  // Değişken yazıyüzü ağırlık
  if (variant === 'weight-light' || variant === 'weight-heavy') {
    const w = option?.weight ?? 400;
    return (
      <span
        className="visual-specimen-word"
        style={{
          fontWeight: w,
          fontVariationSettings: `'wght' ${w}`,
        }}
      >
        {text}
      </span>
    );
  }

  // Hizalama karşılaştırma
  if (variant === 'align-left' || variant === 'align-justify') {
    return (
      <p
        className="visual-specimen-paragraph"
        style={{ textAlign: option?.textAlign ?? 'left', width: '100%' }}
      >
        {text}
      </p>
    );
  }

  // Çizgi kullanımı
  if (variant === 'hyphen-dash' || variant === 'em-dash') {
    const dash = variant === 'em-dash' ? '–' : '-';
    return (
      <span className="visual-specimen-word" style={{ fontSize: '26px', letterSpacing: '-0.5px' }}>
        2024
        <span className={showHighlight ? 'visual-gap-mark' : undefined}>{dash}</span>
        2026
      </span>
    );
  }

  // Anatomik çıkış (ascender) / iniş (descender) bölgesi karşılaştırma SVG
  if (variant === 'ascender-mark' || variant === 'descender-mark') {
    const ratios = measureFontMetrics('Geist, Arial, sans-serif', 700);
    const fontSize = 52;
    const baseY = 58;
    const xTopY = baseY - fontSize * ratios.xHeightRatio;
    const capY = baseY - fontSize * ratios.capHeightRatio;
    const descY = baseY + fontSize * ratios.descenderRatio;
    const glyph = option?.text ?? (variant === 'ascender-mark' ? 'b' : 'p');
    const isAscender = variant === 'ascender-mark';
    const clipId = `quiz-region-${question.id}-${option?.id ?? variant}`;

    return (
      <svg viewBox="0 0 210 88" width="190" height="76" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            {isAscender ? (
              <rect x="0" y="0" width="210" height={xTopY} />
            ) : (
              <rect x="0" y={baseY} width="210" height={88 - baseY} />
            )}
          </clipPath>
        </defs>
        {showHighlight && (
          <rect
            x="20"
            width="170"
            y={isAscender ? capY - 4 : baseY}
            height={isAscender ? xTopY - (capY - 4) : descY + 4 - baseY}
            fill="#D91C1C"
            opacity="0.14"
            rx="3"
          />
        )}
        <line
          x1="20"
          x2="190"
          y1={xTopY}
          y2={xTopY}
          stroke="rgba(37, 38, 32, 0.22)"
          strokeWidth="1.2"
          strokeDasharray="4 3"
        />
        <line
          x1="20"
          x2="190"
          y1={baseY}
          y2={baseY}
          stroke="rgba(37, 38, 32, 0.22)"
          strokeWidth="1.2"
        />
        <text
          x="105"
          y={baseY}
          textAnchor="middle"
          fontFamily="Geist, Arial, sans-serif"
          fontWeight="700"
          fontSize={fontSize}
          fill="#252620"
        >
          {glyph}
        </text>
        {showHighlight && (
          <text
            x="105"
            y={baseY}
            textAnchor="middle"
            fontFamily="Geist, Arial, sans-serif"
            fontWeight="700"
            fontSize={fontSize}
            fill="#D91C1C"
            clipPath={`url(#${clipId})`}
          >
            {glyph}
          </text>
        )}
      </svg>
    );
  }

  // Metrik (taban hattı / x-yüksekliği) karşılaştırma SVG
  if (variant === 'baseline-on' || variant === 'xheight-on') {
    const ratios = measureFontMetrics('Geist, Arial, sans-serif', 700);
    const fontSize = 54;
    const baseY = 58;
    const xTopY = baseY - fontSize * ratios.xHeightRatio;
    const lineY = variant === 'baseline-on' ? baseY : xTopY;

    return (
      <svg viewBox="0 0 210 78" width="180" height="66" aria-hidden="true">
        <text
          x="105"
          y={baseY}
          textAnchor="middle"
          fontFamily="Geist, Arial, sans-serif"
          fontWeight="700"
          fontSize={fontSize}
          fill="#252620"
          letterSpacing="-2"
        >
          {text}
        </text>
        <line
          x1="20"
          x2="190"
          y1={lineY}
          y2={lineY}
          stroke="#ef6847"
          strokeWidth="2.5"
          strokeDasharray={variant === 'xheight-on' ? '4 3' : undefined}
        />
      </svg>
    );
  }

  return <span className="visual-specimen-word">{text}</span>;
}

export function QuizCard({
  quiz,
  termsById,
  onAnswer,
  onAdvance,
  onSkip,
  onStudyWrong,
  onClose,
}: QuizCardProps) {
  const feedbackRef = useRef<HTMLDivElement | null>(null);
  const currentItem = !quiz.completed ? quiz.items[quiz.currentIndex] : null;
  const currentAnswered = Boolean(currentItem?.selectedOptionId);
  const currentQuestionId = currentItem?.question.id ?? '';

  useEffect(() => {
    if (!currentAnswered) return;
    const raf = window.requestAnimationFrame(() => {
      feedbackRef.current?.scrollIntoView({ block: 'nearest', behavior: 'auto' });
    });
    return () => window.cancelAnimationFrame(raf);
  }, [currentAnswered, currentQuestionId]);

  if (quiz.completed) {
    const total = quiz.items.length;
    const correct = quiz.items.filter((i) => i.isCorrect).length;
    const wrongCount = total - correct;

    return (
      <div className="deck">
        <div className="stack stack-back" aria-hidden="true" />
        <div className="stack stack-middle" aria-hidden="true" />
        <article className="quiz-card" style={{ ['--card' as string]: '#DFE6C8' } as CSSProperties}>
          <div className="quiz-header">
            <span className="category-tag">SONUÇ</span>
          </div>
          <div className="quiz-summary-score">
            {correct} / {total}
          </div>
          <h2 className="quiz-prompt" style={{ marginBottom: 8 }}>
            {correct === total
              ? 'Harika, ikisini de doğru yakaladın.'
              : wrongCount === total
                ? 'İki terim de tekrar listene eklendi.'
                : 'Güzel deneme, yanlış terim tekrar listene eklendi.'}
          </h2>
          <p className="term-definition" style={{ maxHeight: 'none' }}>
            {wrongCount > 0
              ? 'Yanlış yanıtladığın terimlerin tekrar aralığı sıfırlandı; doğru yanıtladıkların aralıklı tekrar planına alındı.'
              : 'Doğru yanıtladığın terimler doğrulanmış bilgi olarak kaydedildi ve tekrar takvimine eklendi.'}
          </p>
          <div className="quiz-footer" style={{ flexDirection: 'column' }}>
            {wrongCount > 0 && (
              <button type="button" className="btn-primary" onClick={onStudyWrong}>
                Tekrar çalış
              </button>
            )}
            <button
              type="button"
              className={wrongCount > 0 ? 'btn-secondary' : 'btn-primary'}
              onClick={onClose}
            >
              Desteye dön
            </button>
          </div>
        </article>
      </div>
    );
  }

  const item = quiz.items[quiz.currentIndex];
  const question = item.question;
  const term = termsById[question.termId];
  const cardBg = term ? categoryColor(term.category) : '#EAD2BD';
  const answered = Boolean(item.selectedOptionId);
  const stepLabel = `KENDİNİ SINA · ${quiz.currentIndex + 1}/${quiz.items.length}`;

  return (
    <div className="deck">
      <div className="stack stack-back" aria-hidden="true" />
      <div className="stack stack-middle" aria-hidden="true" />

      <article
        key={question.id}
        className="quiz-card"
        style={{ ['--card' as string]: cardBg } as CSSProperties}
        aria-label={stepLabel}
      >
        <div className="quiz-header">
          <span className="category-tag">{stepLabel}</span>
          <button type="button" className="quiz-skip-btn" onClick={onSkip}>
            Şimdilik geç
          </button>
        </div>

        <h2 className={`quiz-prompt ${question.prompt.length > 150 ? 'is-long' : ''}`}>
          {question.prompt}
        </h2>

        {question.kind === 'concept' ? (
          <>
            {question.image && (
              <div className="quiz-question-media" aria-hidden="true">
                <img
                  src={`${import.meta.env.BASE_URL}${question.image}`}
                  alt=""
                  draggable={false}
                />
              </div>
            )}
            <div className="quiz-options">
              {question.options.map((opt) => {
                const isSelected = item.selectedOptionId === opt.id;
                const isCorrectOpt = opt.id === question.correctOptionId;
                const cls = [
                  'quiz-option',
                  answered && isCorrectOpt ? 'selected-correct' : '',
                  answered && isSelected && !isCorrectOpt ? 'selected-wrong' : '',
                  answered && !isSelected && !isCorrectOpt ? 'is-muted' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <button
                    key={opt.id}
                    type="button"
                    className={cls}
                    disabled={answered}
                    onClick={() => onAnswer(opt.id)}
                  >
                    <span>{opt.label}</span>
                    {answered && isCorrectOpt && <span aria-hidden="true">✓</span>}
                    {answered && isSelected && !isCorrectOpt && <span aria-hidden="true">✕</span>}
                  </button>
                );
              })}
            </div>
          </>
        ) : (
          <>
            {!question.hideReference && (
              <div className="visual-reference-box">
                <span className="visual-box-label">BAŞLANGIÇ</span>
                {renderVisualSpecimen(question, null, false)}
              </div>
            )}

            <div className="visual-compare-grid">
              {question.options.map((opt, idx) => {
                const isSelected = item.selectedOptionId === opt.id;
                const isCorrectOpt = opt.id === question.correctOptionId;
                const cls = [
                  'visual-option-card',
                  answered && isCorrectOpt ? 'selected-correct' : '',
                  answered && isSelected && !isCorrectOpt ? 'selected-wrong' : '',
                ]
                  .filter(Boolean)
                  .join(' ');

                return (
                  <div key={opt.id} className="visual-option-item">
                    <button
                      type="button"
                      className={cls}
                      disabled={answered}
                      aria-label={describeVisualOption(question, opt, idx)}
                      onClick={() => onAnswer(opt.id)}
                    >
                      {renderVisualSpecimen(question, opt, answered && isCorrectOpt)}
                    </button>
                    {answered && isCorrectOpt && (
                      <span className="visual-highlight-pill">{question.highlightLabel}</span>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}

        <div
          ref={feedbackRef}
          className={`quiz-feedback-region ${answered ? 'is-visible' : ''}`}
          role="status"
          aria-live="polite"
          aria-atomic="true"
        >
          {answered && (
            <div className="quiz-feedback">
              <strong>{item.isCorrect ? 'Doğru yanıt' : 'Doğru yanıt bu değildi'}</strong>
              {question.explanation}
            </div>
          )}
        </div>

        {answered && (
          <div className="quiz-footer">
            <button type="button" className="btn-primary" onClick={onAdvance}>
              Devam
            </button>
          </div>
        )}
      </article>
    </div>
  );
}
