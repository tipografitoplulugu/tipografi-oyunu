import type { AlignmentInteraction } from '../../types';

export type AlignValue = 'left' | 'center' | 'right' | 'justify';

const ALIGN_OPTIONS: Array<{ value: AlignValue; label: string }> = [
  { value: 'left', label: 'Sola' },
  { value: 'center', label: 'Ortaya' },
  { value: 'right', label: 'Sağa' },
  { value: 'justify', label: 'İki yana' },
];

export function AlignmentSpecimen({
  config,
  align,
}: {
  config: AlignmentInteraction;
  align: AlignValue;
}) {
  return (
    <div className="specimen no-guides" aria-hidden="true">
      <p className="specimen-align-box" style={{ textAlign: align }}>
        {config.paragraph}
      </p>
    </div>
  );
}

export function AlignmentControl({
  align,
  onChange,
}: {
  align: AlignValue;
  onChange: (v: AlignValue) => void;
}) {
  return (
    <div className="specimen-align-tabs" data-interactive="true" role="group" aria-label="Hizalama seçimi">
      {ALIGN_OPTIONS.map((opt) => (
        <button
          key={opt.value}
          type="button"
          className={align === opt.value ? 'active' : ''}
          onClick={(e) => {
            e.stopPropagation();
            onChange(opt.value);
          }}
        >
          {opt.label}
        </button>
      ))}
    </div>
  );
}
