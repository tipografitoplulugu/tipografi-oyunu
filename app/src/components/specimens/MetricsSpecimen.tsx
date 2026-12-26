import { useEffect, useState } from 'react';
import type { DeckMode, MetricsInteraction, Term } from '../../types';
import { measureFontMetrics } from '../../utils/fontMetrics';

export type MetricsFocus = 'baseline' | 'xheight' | 'both';

export function MetricsSpecimen({
  config,
  mode,
  focus,
}: {
  config: MetricsInteraction;
  mode: DeckMode;
  focus: MetricsFocus;
}) {
  const [ratios, setRatios] = useState(() => measureFontMetrics('Geist, Arial, sans-serif', 700));

  useEffect(() => {
    let active = true;
    const update = () => {
      if (active) {
        setRatios(measureFontMetrics('Geist, Arial, sans-serif', 700));
      }
    };
    update();
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(update);
    }
    return () => {
      active = false;
    };
  }, []);

  const word = config.word ?? 'Hpx';
  const viewW = 300;
  const viewH = 200;
  const fontSize = 112;
  const baselineY = 134;
  const xHeightY = baselineY - fontSize * ratios.xHeightRatio;
  const capHeightY = baselineY - fontSize * ratios.capHeightRatio;

  const showBaseline = mode === 'explore' && (focus === 'baseline' || focus === 'both');
  const showXHeight = mode === 'explore' && (focus === 'xheight' || focus === 'both');

  return (
    <div className="specimen no-guides" aria-hidden="true">
      <svg
        className="metrics-svg"
        viewBox={`0 0 ${viewW} ${viewH}`}
        preserveAspectRatio="xMidYMid meet"
      >
        <line
          x1="12"
          x2={viewW - 12}
          y1={capHeightY}
          y2={capHeightY}
          stroke="rgba(37,38,32,0.12)"
          strokeDasharray="3 4"
          strokeWidth="1"
        />

        <text
          x={viewW / 2}
          y={baselineY}
          textAnchor="middle"
          fontFamily="Geist, Arial, sans-serif"
          fontWeight="700"
          fontSize={fontSize}
          fill="#252620"
          letterSpacing="-4"
        >
          {word}
        </text>

        {showXHeight && (
          <g>
            <line
              x1="12"
              x2={viewW - 12}
              y1={xHeightY}
              y2={xHeightY}
              stroke="#4c6e32"
              strokeWidth="2"
              strokeDasharray="5 4"
            />
            <text
              x={viewW - 14}
              y={xHeightY - 6}
              textAnchor="end"
              fontFamily="Geist, Arial, sans-serif"
              fontSize="11"
              fontWeight="600"
              fill="#34501e"
            >
              x-yüksekliği
            </text>
          </g>
        )}

        {showBaseline && (
          <g>
            <line
              x1="12"
              x2={viewW - 12}
              y1={baselineY}
              y2={baselineY}
              stroke="#ef6847"
              strokeWidth="2.2"
            />
            <circle cx="16" cy={baselineY} r="3.5" fill="#dfe6c8" stroke="#ef6847" strokeWidth="1.5" />
            <text
              x="26"
              y={baselineY + 18}
              fontFamily="Geist, Arial, sans-serif"
              fontSize="11"
              fontWeight="600"
              fill="#9a371e"
            >
              taban hattı
            </text>
          </g>
        )}
      </svg>
    </div>
  );
}

export function MetricsControl({
  term,
  focus,
  onChange,
}: {
  term: Term;
  focus: MetricsFocus;
  onChange: (v: MetricsFocus) => void;
}) {
  return (
    <div
      className="metrics-toggle"
      data-interactive="true"
      role="group"
      aria-label={`${term.name} kılavuz seçimi`}
    >
      <button
        type="button"
        className={focus === 'baseline' ? 'active' : ''}
        aria-pressed={focus === 'baseline'}
        onClick={(e) => {
          e.stopPropagation();
          onChange('baseline');
        }}
      >
        Taban hattı
      </button>
      <button
        type="button"
        className={focus === 'xheight' ? 'active' : ''}
        aria-pressed={focus === 'xheight'}
        onClick={(e) => {
          e.stopPropagation();
          onChange('xheight');
        }}
      >
        x-yüksekliği
      </button>
      <button
        type="button"
        className={focus === 'both' ? 'active' : ''}
        aria-pressed={focus === 'both'}
        onClick={(e) => {
          e.stopPropagation();
          onChange('both');
        }}
      >
        İkisi
      </button>
    </div>
  );
}
