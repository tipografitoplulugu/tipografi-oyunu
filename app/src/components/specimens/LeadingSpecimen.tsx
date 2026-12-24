import type { LeadingInteraction, Term } from '../../types';

export function LeadingSpecimen({
  term,
  config,
  ratio,
}: {
  term: Term;
  config: LeadingInteraction;
  ratio: number;
}) {
  const lines = config.lines ?? ['Harfler arasında', 'nefes alan satır', 'okumayı açar.'];

  return (
    <div className="specimen no-guides" aria-hidden="true">
      <div className="specimen-leading-lines">
        {lines.map((line, i) => (
          <div
            key={`${term.id}-line-${i}`}
            className="specimen-leading-line"
            style={{ lineHeight: ratio }}
          >
            {line}
          </div>
        ))}
      </div>
    </div>
  );
}

export function LeadingControl({
  term,
  config,
  ratio,
  onChange,
}: {
  term: Term;
  config: LeadingInteraction;
  ratio: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="specimen-control" data-interactive="true">
      <label htmlFor={`lead-${term.id}`}>Satır aralığı</label>
      <input
        id={`lead-${term.id}`}
        type="range"
        min={config.min}
        max={config.max}
        step={config.step ?? 0.05}
        value={ratio}
        aria-label="Satırların taban hatları arasındaki oran"
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => e.stopPropagation()}
        onChange={(e) => onChange(Number(e.target.value))}
      />
      <output htmlFor={`lead-${term.id}`}>{ratio.toFixed(2).replace('.', ',')}</output>
    </div>
  );
}
