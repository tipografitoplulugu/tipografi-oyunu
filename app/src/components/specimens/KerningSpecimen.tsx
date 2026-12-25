import type { CSSProperties } from 'react';
import type { DeckMode, KerningInteraction, Term } from '../../types';
import { formatSigned } from '../../utils/turkish';
import { SpecimenBaselineRow, SpecimenCapLine } from './SpecimenBaselineRow';

interface KerningSpecimenProps {
  term: Term;
  config: KerningInteraction;
  mode: DeckMode;
  value: number;
  hasInteracted: boolean;
}

export function KerningSpecimen({
  term,
  config,
  mode,
  value,
  hasInteracted,
}: KerningSpecimenProps) {
  const chars = Array.from(term.sample);
  const pairIndex = Math.min(Math.max(config.pairIndex ?? 0, 0), Math.max(chars.length - 2, 0));
  const isShort = chars.length <= 2;

  return (
    <div
      className={`specimen ${!hasInteracted && mode === 'explore' ? 'is-kerning' : ''}`}
      aria-hidden="true"
    >
      <SpecimenBaselineRow>
        <span
          className={`sample-text ${!isShort ? (chars.length > 5 ? 'is-long' : 'is-medium') : ''}`}
          style={{ letterSpacing: 0, fontKerning: 'none' }}
        >
          <SpecimenCapLine />
          {chars.map((ch, idx) => {
            const isTarget = idx === pairIndex && idx < chars.length - 1;
            const shouldAnimate = isTarget && !hasInteracted && mode === 'explore';
            const pairStyle: CSSProperties | undefined = isTarget
              ? shouldAnimate
                ? ({ ['--kern-init' as string]: `${config.initial}px` } as CSSProperties)
                : { marginRight: `${value}px` }
              : undefined;
            return (
              <span
                key={`${term.id}-${idx}`}
                className={shouldAnimate ? 'sample-pair-anim' : undefined}
                style={pairStyle}
              >
                {ch}
              </span>
            );
          })}
        </span>
      </SpecimenBaselineRow>
      {mode === 'explore' && config.sampleNote && (
        <span className="sample-note">{config.sampleNote}</span>
      )}
    </div>
  );
}

interface KerningControlProps {
  term: Term;
  config: KerningInteraction;
  value: number;
  onInteract: () => void;
  onChange: (v: number) => void;
}

export function KerningControl({
  term,
  config,
  value,
  onInteract,
  onChange,
}: KerningControlProps) {
  return (
    <div className="specimen-control" data-interactive="true">
      <label htmlFor={`kern-${term.id}`}>Aralığı dene</label>
      <input
        id={`kern-${term.id}`}
        type="range"
        min={config.min}
        max={config.max}
        step={config.step ?? 1}
        value={value}
        aria-label="Örnek harf çiftinin aralığı"
        onPointerDown={(e) => {
          e.stopPropagation();
          onInteract();
        }}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={`kern-${term.id}`}>{formatSigned(value)}</output>
    </div>
  );
}
