import type { Term, TrackingInteraction } from '../../types';
import { formatSigned } from '../../utils/turkish';
import { SpecimenBaselineRow, SpecimenCapLine } from './SpecimenBaselineRow';

export function TrackingSpecimen({ term, value }: { term: Term; value: number }) {
  const len = Array.from(term.sample).length;
  const maxTracking =
    term.interaction.type === 'tracking' ? Math.max(term.interaction.max, 0) : 0;
  const safeSize =
    len >= 6
      ? `clamp(28px, min(72cqh, calc((100cqw - ${maxTracking * (len - 1)}px) / 4.6)), 108px)`
      : 'clamp(44px, min(78cqh, 30cqw), 120px)';

  return (
    <div className="specimen" aria-hidden="true">
      <SpecimenBaselineRow>
        <span
          className="sample-text"
          style={{
            fontSize: safeSize,
            letterSpacing: `${value}px`,
            marginRight: `${-value}px`,
          }}
        >
          <SpecimenCapLine />
          {term.sample}
        </span>
      </SpecimenBaselineRow>
    </div>
  );
}

export function TrackingControl({
  term,
  config,
  value,
  onChange,
}: {
  term: Term;
  config: TrackingInteraction;
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="specimen-control" data-interactive="true">
      <label htmlFor={`track-${term.id}`}>Döşemeyi dene</label>
      <input
        id={`track-${term.id}`}
        type="range"
        min={config.min}
        max={config.max}
        step={config.step ?? 0.5}
        value={value}
        aria-label="Tüm harflerin aralığı"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={`track-${term.id}`}>{formatSigned(Math.round(value))}</output>
    </div>
  );
}
