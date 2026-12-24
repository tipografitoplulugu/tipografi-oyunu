import type { Term, VariableInteraction } from '../../types';
import { SpecimenBaselineRow, SpecimenCapLine } from './SpecimenBaselineRow';

export function VariableSpecimen({ term, weight }: { term: Term; weight: number }) {
  return (
    <div className="specimen" aria-hidden="true">
      <SpecimenBaselineRow>
        <span
          className="sample-text"
          style={{
            fontWeight: weight,
            fontVariationSettings: `'wght' ${weight}`,
            letterSpacing: '-0.05em',
          }}
        >
          <SpecimenCapLine />
          {term.sample}
        </span>
      </SpecimenBaselineRow>
    </div>
  );
}

export function VariableControl({
  term,
  config,
  weight,
  onChange,
}: {
  term: Term;
  config: VariableInteraction;
  weight: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="specimen-control" data-interactive="true">
      <label htmlFor={`wght-${term.id}`}>Ağırlık (wght)</label>
      <input
        id={`wght-${term.id}`}
        type="range"
        min={config.min}
        max={config.max}
        step={config.step ?? 10}
        value={weight}
        aria-label="Değişken font ağırlık ekseni"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={`wght-${term.id}`}>{weight}</output>
    </div>
  );
}
