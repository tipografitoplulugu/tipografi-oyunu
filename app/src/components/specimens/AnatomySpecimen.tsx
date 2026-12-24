import type { AnatomyInteraction, DeckMode } from '../../types';

export function AnatomySpecimen({
  config,
  mode,
  selectedId,
  onSelect,
}: {
  config: AnatomyInteraction;
  mode: DeckMode;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  return (
    <div className="specimen no-guides">
      <div className="anatomy-stage">
        <svg
          className="anatomy-svg"
          viewBox="0 0 260 210"
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`${config.glyph} harfinin etkileşimli anatomi bölgeleri`}
        >
          <line
            x1="28"
            x2="232"
            y1="176"
            y2="176"
            stroke="rgba(37,38,32,0.16)"
            strokeWidth="1"
          />
          <text
            x="126"
            y="176"
            textAnchor="middle"
            fontFamily="Geist, Arial, sans-serif"
            fontWeight="700"
            fontSize="190"
            fill="#252620"
          >
            {config.glyph}
          </text>

          {mode === 'explore' &&
            config.hotspots.map((spot) => {
              const isActive = spot.id === selectedId;
              return (
                <g
                  key={spot.id}
                  className="anatomy-dot-group"
                  data-interactive="true"
                  role="button"
                  tabIndex={0}
                  aria-label={spot.label}
                  aria-pressed={isActive}
                  onPointerDown={(e) => e.stopPropagation()}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelect(spot.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      e.stopPropagation();
                      onSelect(spot.id);
                    }
                  }}
                >
                  <circle cx={spot.cx} cy={spot.cy} r={Math.max(spot.r, 22)} fill="transparent" />
                  <circle
                    cx={spot.cx}
                    cy={spot.cy}
                    r={isActive ? 11 : 8}
                    fill={isActive ? '#ef6847' : '#f5f4ef'}
                    stroke={isActive ? '#252620' : '#ef6847'}
                    strokeWidth="2.5"
                  />
                </g>
              );
            })}
        </svg>
      </div>
    </div>
  );
}

export function AnatomyCallout({
  config,
  selectedId,
}: {
  config: AnatomyInteraction;
  selectedId: string | null;
}) {
  const activeSpot = config.hotspots.find((h) => h.id === selectedId) ?? config.hotspots[0];
  if (!activeSpot) return null;

  return (
    <div className="anatomy-callout" data-interactive="true">
      <strong>{activeSpot.label}:</strong>
      {activeSpot.description}
    </div>
  );
}
