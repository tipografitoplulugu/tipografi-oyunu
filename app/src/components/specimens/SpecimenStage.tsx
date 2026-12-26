import type { DeckMode, Term } from '../../types';
import { AlignmentSpecimen, AlignmentControl } from './AlignmentSpecimen';
import { AnatomySpecimen, AnatomyCallout } from './AnatomySpecimen';
import { KerningSpecimen, KerningControl } from './KerningSpecimen';
import { LeadingSpecimen, LeadingControl } from './LeadingSpecimen';
import { MetricsSpecimen, MetricsControl } from './MetricsSpecimen';
import { TrackingSpecimen, TrackingControl } from './TrackingSpecimen';
import { TypographicSpecimen } from './TypographicSpecimen';
import { VariableSpecimen, VariableControl } from './VariableSpecimen';

export interface SpecimenState {
  kerning: number;
  setKerning: (v: number) => void;
  kerningInteracted: boolean;
  setKerningInteracted: (v: boolean) => void;
  tracking: number;
  setTracking: (v: number) => void;
  leading: number;
  setLeading: (v: number) => void;
  weight: number;
  setWeight: (v: number) => void;
  metricsFocus: 'baseline' | 'xheight' | 'both';
  setMetricsFocus: (v: 'baseline' | 'xheight' | 'both') => void;
  anatomySelectedId: string | null;
  setAnatomySelectedId: (id: string | null) => void;
  alignment: 'left' | 'center' | 'right' | 'justify';
  setAlignment: (v: 'left' | 'center' | 'right' | 'justify') => void;
}

interface StageProps {
  term: Term;
  mode: DeckMode;
  state: SpecimenState;
}

export function SpecimenStage({ term, mode, state }: StageProps) {
  const { interaction } = term;

  switch (interaction.type) {
    case 'kerning':
      return (
        <KerningSpecimen
          term={term}
          config={interaction}
          mode={mode}
          value={state.kerning}
          hasInteracted={state.kerningInteracted}
        />
      );
    case 'tracking':
      return <TrackingSpecimen term={term} value={state.tracking} />;
    case 'leading':
      return <LeadingSpecimen term={term} config={interaction} mode={mode} ratio={state.leading} />;
    case 'variable':
      return <VariableSpecimen term={term} weight={state.weight} />;
    case 'metrics':
      return (
        <MetricsSpecimen
          config={interaction}
          mode={mode}
          focus={term.id === 'x-yuksekligi' ? 'both' : state.metricsFocus}
        />
      );
    case 'anatomy':
      return (
        <AnatomySpecimen
          config={interaction}
          mode={mode}
          selectedId={state.anatomySelectedId}
          onSelect={state.setAnatomySelectedId}
        />
      );
    case 'alignment':
      return <AlignmentSpecimen config={interaction} align={state.alignment} />;
    case 'static':
    default: {
      if (term.svgSpecimen) {
        const svgPath =
          mode === 'study' && term.studySvgSpecimen ? term.studySvgSpecimen : term.svgSpecimen;
        return (
          <div className="specimen no-guides is-svg-asset" aria-hidden="true">
            <img
              className="specimen-svg-img"
              src={`${import.meta.env.BASE_URL}${svgPath}`}
              alt=""
              draggable={false}
            />
          </div>
        );
      }
      const variant = interaction.type === 'static' ? interaction.variant ?? 'default' : 'default';
      return <TypographicSpecimen term={term} variant={variant} mode={mode} />;
    }
  }
}

export function SpecimenControl({ term, mode, state }: StageProps) {
  if (mode !== 'explore') return null;
  const { interaction } = term;

  switch (interaction.type) {
    case 'kerning':
      return (
        <KerningControl
          term={term}
          config={interaction}
          value={state.kerning}
          onInteract={() => state.setKerningInteracted(true)}
          onChange={(v) => {
            state.setKerningInteracted(true);
            state.setKerning(v);
          }}
        />
      );
    case 'tracking':
      return (
        <TrackingControl
          term={term}
          config={interaction}
          value={state.tracking}
          onChange={state.setTracking}
        />
      );
    case 'leading':
      return (
        <LeadingControl
          term={term}
          config={interaction}
          ratio={state.leading}
          onChange={state.setLeading}
        />
      );
    case 'variable':
      return (
        <VariableControl
          term={term}
          config={interaction}
          weight={state.weight}
          onChange={state.setWeight}
        />
      );
    case 'metrics':
      if (term.id === 'x-yuksekligi') return null;
      return (
        <MetricsControl
          term={term}
          focus={state.metricsFocus}
          onChange={state.setMetricsFocus}
        />
      );
    case 'anatomy':
      return (
        <AnatomyCallout
          config={interaction}
          selectedId={state.anatomySelectedId}
        />
      );
    case 'alignment':
      return (
        <AlignmentControl
          align={state.alignment}
          onChange={state.setAlignment}
        />
      );
    case 'static':
    default:
      return null;
  }
}
