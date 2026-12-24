import type { ReactNode } from 'react';

export function SpecimenBaselineRow({ children }: { children: ReactNode }) {
  return (
    <div className="specimen-baseline-row">
      <span className="specimen-wing specimen-wing-left" aria-hidden="true">
        <span className="specimen-baseline-line" />
        <span className="crosshair" />
      </span>
      {children}
      <span className="specimen-wing specimen-wing-right" aria-hidden="true" />
    </div>
  );
}
