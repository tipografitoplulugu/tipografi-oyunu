import type { DeckMode, LeadingInteraction, Term } from '../../types';

const DEFAULT_LINES = ['Çok dar veya', 'çok geniş satırlama', 'okunabilirliği etkiler.'];

export function LeadingSpecimen({
  term,
  config,
  mode,
  ratio,
}: {
  term: Term;
  config: LeadingInteraction;
  mode: DeckMode;
  ratio: number;
}) {
  const rawLines = config.lines ?? DEFAULT_LINES;
  const lines =
    mode === 'study'
      ? rawLines.map((line) => line.replace(/satırlama/giu, '____'))
      : rawLines;

  return (
    <div className="specimen no-guides" aria-hidden="true">
      <div className="specimen-leading-lines">
        {lines.map((line, i) => (
          <div
            key={`${term.id}-line-${i}`}
            className="specimen-leading-line"
            style={{ lineHeight: ratio }}
          >
            <span className="specimen-leading-baseline-anchor" aria-hidden="true">
              <span className="specimen-leading-baseline" />
            </span>
            <span className="specimen-leading-text">{line}</span>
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
