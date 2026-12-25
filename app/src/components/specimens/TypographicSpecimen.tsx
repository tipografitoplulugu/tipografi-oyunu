import type { DeckMode, StaticSpecimenVariant, Term } from '../../types';
import { SpecimenBaselineRow, SpecimenCapLine } from './SpecimenBaselineRow';

const INK = '#252620';
const ACCENT = '#d95f38';
const GUIDE = 'rgba(37, 38, 32, 0.22)';
const GUIDE_SOFT = 'rgba(37, 38, 32, 0.14)';

const FONT_CLASS_MAP: Partial<Record<StaticSpecimenVariant, string>> = {
  slab: 'is-slab',
  serif: 'is-serif',
  'serif-italic': 'is-serif-italic',
  didone: 'is-didone',
  blackletter: 'is-blackletter',
  'single-storey': 'is-single-storey',
  script: 'is-script',
  backslant: 'is-backslant',
  ligature: 'is-ligature',
  dash: 'is-dash',
};

export function getDetailSampleClass(variant?: StaticSpecimenVariant): string {
  if (!variant) return '';
  switch (variant) {
    case 'slab':
      return 'sample-font-slab';
    case 'serif':
    case 'ligature':
    case 'swash':
    case 'oldstyle-nums':
    case 'faux-italic':
    case 'axis':
      return 'sample-font-serif';
    case 'serif-italic':
      return 'sample-font-serif-italic';
    case 'didone':
    case 'contrast':
    case 'stress':
    case 'optical-size':
      return 'sample-font-didone';
    case 'blackletter':
      return 'sample-font-blackletter';
    case 'single-storey':
      return 'sample-font-single-storey';
    case 'script':
      return 'sample-font-script';
    case 'backslant':
      return 'sample-font-backslant';
    default:
      return '';
  }
}

interface TypographicSpecimenProps {
  term: Term;
  variant: StaticSpecimenVariant;
  mode?: DeckMode;
}

export function TypographicSpecimen({
  term,
  variant,
  mode = 'explore',
}: TypographicSpecimenProps) {
  switch (variant) {
    case 'faux-italic':
      return (
        <div className="specimen" aria-hidden="true">
          <SpecimenBaselineRow>
            <span className="sample-faux-wrap">
              <span className="sample-text is-serif sample-faux-ghost">
                <SpecimenCapLine />
                {term.sample}
              </span>
              <span className="sample-text is-serif sample-faux-skew">{term.sample}</span>
            </span>
          </SpecimenBaselineRow>
        </div>
      );

    case 'swash':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="138" x2="300" y2="138" stroke={GUIDE} strokeWidth="1" />
            <text x="160" y="138" textAnchor="middle" fontFamily="'EB Garamond', Georgia, serif" fontStyle="italic" fontWeight="600" fontSize="144" fill={INK}>
              {term.sample}
            </text>
          </svg>
        </div>
      );

    case 'small-caps':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="44" x2="300" y2="44" stroke={GUIDE_SOFT} strokeWidth="1" strokeDasharray="4 4" />
            <line x1="20" y1="78" x2="300" y2="78" stroke={ACCENT} strokeWidth="1" strokeDasharray="4 3" opacity="0.7" />
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1.2" />
            <text
              x="160"
              y="142"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fill={INK}
            >
              <tspan fontSize="136" fontWeight="650">
                T
              </tspan>
              <tspan fontSize="88" fontWeight="680" letterSpacing="3">
                İPO
              </tspan>
            </text>
            <line x1="278" y1="78" x2="278" y2="142" stroke={ACCENT} strokeWidth="1.5" />
            <line x1="273" y1="78" x2="283" y2="78" stroke={ACCENT} strokeWidth="1.5" />
            <line x1="273" y1="142" x2="283" y2="142" stroke={ACCENT} strokeWidth="1.5" />
          </svg>
        </div>
      );

    case 'oldstyle-nums':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="36" x2="300" y2="36" stroke={GUIDE_SOFT} strokeWidth="1" strokeDasharray="4 4" />
            <line x1="20" y1="72" x2="300" y2="72" stroke={ACCENT} strokeWidth="1" strokeDasharray="4 3" opacity="0.7" />
            <line x1="20" y1="126" x2="300" y2="126" stroke={GUIDE} strokeWidth="1.2" />
            <line x1="20" y1="158" x2="300" y2="158" stroke={GUIDE_SOFT} strokeWidth="1" strokeDasharray="4 4" />
            {/* 1 (x-height), 8 (ascender), 9 (descender), 4 (descender) */}
            <text
              x="76"
              y="126"
              textAnchor="middle"
              fontFamily="'EB Garamond', Georgia, serif"
              fontWeight="600"
              fontSize="94"
              fill={INK}
            >
              1
            </text>
            <text
              x="132"
              y="126"
              textAnchor="middle"
              fontFamily="'EB Garamond', Georgia, serif"
              fontWeight="600"
              fontSize="118"
              fill={INK}
            >
              8
            </text>
            <text
              x="189"
              y="156"
              textAnchor="middle"
              fontFamily="'EB Garamond', Georgia, serif"
              fontWeight="600"
              fontSize="116"
              fill={INK}
            >
              9
            </text>
            <text
              x="246"
              y="156"
              textAnchor="middle"
              fontFamily="'EB Garamond', Georgia, serif"
              fontWeight="600"
              fontSize="116"
              fill={INK}
            >
              4
            </text>
          </svg>
        </div>
      );

    case 'contrast':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1" />
            <line x1="160" y1="24" x2="160" y2="156" stroke={GUIDE_SOFT} strokeWidth="1" strokeDasharray="3 4" />
            <text
              x="92"
              y="142"
              textAnchor="middle"
              fontFamily="'Bodoni Moda', Georgia, serif"
              fontWeight="700"
              fontSize="148"
              fill={INK}
            >
              o
            </text>
            {/* Thin/thick contrast callouts */}
            <line x1="92" y1="54" x2="92" y2="70" stroke={ACCENT} strokeWidth="2.5" strokeLinecap="round" />
            <line x1="48" y1="108" x2="72" y2="108" stroke={ACCENT} strokeWidth="2.5" strokeLinecap="round" />
            <text
              x="228"
              y="142"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontWeight="600"
              fontSize="140"
              fill={INK}
            >
              o
            </text>
            <line x1="228" y1="55" x2="228" y2="75" stroke={ACCENT} strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
            <line x1="186" y1="106" x2="206" y2="106" stroke={ACCENT} strokeWidth="2.5" strokeLinecap="round" opacity="0.5" />
          </svg>
        </div>
      );

    case 'stress':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1" />
            <text
              x="92"
              y="142"
              textAnchor="middle"
              fontFamily="'EB Garamond', Georgia, serif"
              fontWeight="600"
              fontSize="158"
              fill={INK}
            >
              o
            </text>
            <line x1="69" y1="42" x2="115" y2="156" stroke={ACCENT} strokeWidth="2.4" strokeDasharray="5 4" />
            <text
              x="228"
              y="142"
              textAnchor="middle"
              fontFamily="'Bodoni Moda', Georgia, serif"
              fontWeight="700"
              fontSize="146"
              fill={INK}
            >
              o
            </text>
            <line x1="228" y1="42" x2="228" y2="156" stroke={ACCENT} strokeWidth="2.4" strokeDasharray="5 4" />
          </svg>
        </div>
      );

    case 'axis':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="146" x2="300" y2="146" stroke={GUIDE} strokeWidth="1" />
            <text
              x="160"
              y="146"
              textAnchor="middle"
              fontFamily="'EB Garamond', Georgia, serif"
              fontWeight="600"
              fontSize="180"
              fill={INK}
            >
              o
            </text>
            <line x1="160" y1="16" x2="160" y2="168" stroke={GUIDE} strokeWidth="1.6" strokeDasharray="4 4" />
            <line x1="133" y1="18" x2="187" y2="166" stroke={ACCENT} strokeWidth="2.5" strokeDasharray="5 3" />
            <path d="M 160 56 A 36 36 0 0 0 147 58" fill="none" stroke={ACCENT} strokeWidth="2" />
            <circle cx="148" cy="60" r="3" fill={ACCENT} />
          </svg>
        </div>
      );

    case 'reverse-stress':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="146" x2="300" y2="146" stroke={GUIDE} strokeWidth="1" />
            {/* Reverse stress T: thick horizontal bar, thin vertical stem */}
            <g fill={INK}>
              <rect x="44" y="36" width="102" height="28" rx="1" />
              <rect x="91" y="62" width="8" height="84" />
              <rect x="76" y="138" width="38" height="8" rx="1" />
              <rect x="44" y="36" width="8" height="40" rx="1" />
              <rect x="138" y="36" width="8" height="40" rx="1" />
            </g>
            <line x1="36" y1="50" x2="154" y2="50" stroke={ACCENT} strokeWidth="2" opacity="0.55" />
            {/* Traditional Bodoni T: thin horizontal bar, thick vertical stem */}
            <text
              x="228"
              y="146"
              textAnchor="middle"
              fontFamily="'Bodoni Moda', Georgia, serif"
              fontWeight="700"
              fontSize="152"
              fill={INK}
            >
              T
            </text>
          </svg>
        </div>
      );

    case 'bracket':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1" />
            <text
              x="104"
              y="142"
              textAnchor="middle"
              fontFamily="'EB Garamond', Georgia, serif"
              fontWeight="600"
              fontSize="168"
              fill={INK}
            >
              n
            </text>
            <circle cx="77" cy="134" r="14" fill="none" stroke={ACCENT} strokeWidth="2.2" />
            <text
              x="226"
              y="142"
              textAnchor="middle"
              fontFamily="'Arvo', Georgia, serif"
              fontWeight="700"
              fontSize="140"
              fill={INK}
            >
              l
            </text>
            <rect x="236" y="121" width="18" height="18" fill="none" stroke={ACCENT} strokeWidth="2.2" strokeDasharray="3 2" />
          </svg>
        </div>
      );

    case 'ink-trap':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="150" x2="300" y2="150" stroke={GUIDE} strokeWidth="1" />
            {/* Bold geometric M with deep triangular ink traps */}
            <path
              d="
                M 80 150
                L 80 28
                L 116 28
                L 160 112
                L 204 28
                L 240 28
                L 240 150
                L 210 150
                L 210 74
                L 202 74
                L 168 139
                L 152 139
                L 118 74
                L 110 74
                L 110 150
                Z
              "
              fill={INK}
            />
            {/* Carved ink trap wedges in card-matching highlight circles */}
            <polygon points="110,60 124,78 110,84" fill="#f7f5ef" opacity="0.92" />
            <polygon points="210,60 196,78 210,84" fill="#f7f5ef" opacity="0.92" />
            <polygon points="154,116 160,96 166,116" fill="#f7f5ef" opacity="0.92" />
            <circle cx="114" cy="74" r="14" fill="none" stroke={ACCENT} strokeWidth="2" strokeDasharray="3 2.5" />
            <circle cx="206" cy="74" r="14" fill="none" stroke={ACCENT} strokeWidth="2" strokeDasharray="3 2.5" />
            <circle cx="160" cy="108" r="13" fill="none" stroke={ACCENT} strokeWidth="2" strokeDasharray="3 2.5" />
          </svg>
        </div>
      );

    case 'flare':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="150" x2="300" y2="150" stroke={GUIDE} strokeWidth="1" />
            <line x1="20" y1="32" x2="300" y2="32" stroke={GUIDE_SOFT} strokeWidth="1" strokeDasharray="4 4" />
            {/* Smoothly flared humanist stem "I" */}
            <path
              d="
                M 134 32
                Q 149 58 149 91
                Q 149 124 134 150
                L 186 150
                Q 171 124 171 91
                Q 171 58 186 32
                Z
              "
              fill={INK}
            />
            <path d="M 116 146 L 136 122" fill="none" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" />
            <path d="M 204 146 L 184 122" fill="none" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" />
            <path d="M 116 36 L 136 60" fill="none" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" />
            <path d="M 204 36 L 184 60" fill="none" stroke={ACCENT} strokeWidth="2" strokeLinecap="round" />
          </svg>
        </div>
      );

    case 'grade':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1" />
            {/* Identical bounding box widths demonstrating GRAD vs weight */}
            <line x1="56" y1="34" x2="56" y2="152" stroke={ACCENT} strokeWidth="1.4" strokeDasharray="4 3" opacity="0.7" />
            <line x1="136" y1="34" x2="136" y2="152" stroke={ACCENT} strokeWidth="1.4" strokeDasharray="4 3" opacity="0.7" />
            <line x1="184" y1="34" x2="184" y2="152" stroke={ACCENT} strokeWidth="1.4" strokeDasharray="4 3" opacity="0.7" />
            <line x1="264" y1="34" x2="264" y2="152" stroke={ACCENT} strokeWidth="1.4" strokeDasharray="4 3" opacity="0.7" />
            <text
              x="96"
              y="142"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontSize="138"
              style={{ fontVariationSettings: "'wght' 300", fontWeight: 300 }}
              fill={INK}
            >
              c
            </text>
            <text
              x="224"
              y="142"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontSize="138"
              style={{ fontVariationSettings: "'wght' 780", fontWeight: 780 }}
              fill={INK}
            >
              c
            </text>
          </svg>
        </div>
      );

    case 'condensed-wide':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="16" y1="142" x2="304" y2="142" stroke={GUIDE} strokeWidth="1" />
            <g transform="translate(56 142) scale(0.62 1)">
              <text x="0" y="0" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="130" fill={INK}>
                A
              </text>
            </g>
            <g transform="translate(138 142) scale(1 1)">
              <text x="0" y="0" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="130" fill={INK}>
                A
              </text>
            </g>
            <g transform="translate(242 142) scale(1.36 1)">
              <text x="0" y="0" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="130" fill={INK}>
                A
              </text>
            </g>
          </svg>
        </div>
      );

    case 'optical-size':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1" />
            <line x1="20" y1="54" x2="300" y2="54" stroke={GUIDE_SOFT} strokeWidth="1" strokeDasharray="4 4" />
            {/* Sturdy text-size style */}
            <text
              x="96"
              y="142"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontWeight="600"
              fontSize="136"
              letterSpacing="1"
              fill={INK}
            >
              a
            </text>
            {/* Refined high-contrast display style */}
            <text
              x="224"
              y="142"
              textAnchor="middle"
              fontFamily="'Bodoni Moda', Georgia, serif"
              fontWeight="700"
              fontSize="148"
              fill={INK}
            >
              a
            </text>
            <line x1="160" y1="28" x2="160" y2="154" stroke={GUIDE_SOFT} strokeWidth="1" strokeDasharray="3 4" />
          </svg>
        </div>
      );

    case 'overshoot':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <rect x="160" y="34" width="120" height="8" fill={ACCENT} opacity="0.22" />
            <rect x="160" y="138" width="120" height="8" fill={ACCENT} opacity="0.22" />
            <line x1="20" y1="42" x2="300" y2="42" stroke={ACCENT} strokeWidth="1.2" strokeDasharray="4 3" />
            <line x1="20" y1="138" x2="300" y2="138" stroke={ACCENT} strokeWidth="1.2" />
            <text
              x="104"
              y="138"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontWeight="700"
              fontSize="134"
              fill={INK}
            >
              H
            </text>
            <text
              x="216"
              y="142"
              textAnchor="middle"
              fontFamily="var(--font-sans)"
              fontWeight="700"
              fontSize="146"
              fill={INK}
            >
              O
            </text>
          </svg>
        </div>
      );

    case 'metric-xline':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1.2" />
            <line x1="20" y1="68" x2="300" y2="68" stroke={ACCENT} strokeWidth="2.4" strokeDasharray="6 4" />
            <text x="160" y="142" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="136" fill={INK}>
              xh
            </text>
          </svg>
        </div>
      );

    case 'metric-capline':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1.2" />
            <line x1="20" y1="44" x2="300" y2="44" stroke={ACCENT} strokeWidth="2.4" strokeDasharray="6 4" />
            <text x="160" y="142" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="136" fill={INK}>
              HE
            </text>
          </svg>
        </div>
      );

    case 'metric-capheight':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <rect x="30" y="44" width="218" height="98" fill={ACCENT} opacity="0.11" />
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1.2" />
            <line x1="20" y1="44" x2="300" y2="44" stroke={GUIDE} strokeWidth="1.2" strokeDasharray="4 4" />
            <text x="138" y="142" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="136" fill={INK}>
              HT
            </text>
            <line x1="268" y1="44" x2="268" y2="142" stroke={ACCENT} strokeWidth="2.2" />
            <line x1="260" y1="44" x2="276" y2="44" stroke={ACCENT} strokeWidth="2.2" />
            <line x1="260" y1="142" x2="276" y2="142" stroke={ACCENT} strokeWidth="2.2" />
          </svg>
        </div>
      );

    case 'metric-ascender':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <rect x="30" y="34" width="260" height="38" fill={ACCENT} opacity="0.14" />
            <line x1="20" y1="34" x2="300" y2="34" stroke={ACCENT} strokeWidth="2.2" strokeDasharray="5 3" />
            <line x1="20" y1="72" x2="300" y2="72" stroke={GUIDE} strokeWidth="1" strokeDasharray="4 4" />
            <line x1="20" y1="142" x2="300" y2="142" stroke={GUIDE} strokeWidth="1.2" />
            <text x="160" y="142" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="134" fill={INK}>
              dh
            </text>
          </svg>
        </div>
      );

    case 'metric-descender':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <rect x="30" y="122" width="260" height="38" fill={ACCENT} opacity="0.14" />
            <line x1="20" y1="122" x2="300" y2="122" stroke={GUIDE} strokeWidth="1.2" />
            <line x1="20" y1="160" x2="300" y2="160" stroke={ACCENT} strokeWidth="2.2" strokeDasharray="5 3" />
            <text x="160" y="122" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="132" fill={INK}>
              jp
            </text>
          </svg>
        </div>
      );

    case 'movable-type':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            {/* Minimal isometric metal type sort block with groove & mirrored raised A */}
            <polygon points="104,48 160,22 216,48 160,74" fill="#d9d6cc" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
            <polygon points="104,48 160,74 160,152 104,126" fill="#bab6aa" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
            <polygon points="160,74 216,48 216,126 160,152" fill="#8f8b80" stroke={INK} strokeWidth="2" strokeLinejoin="round" />
            {/* Nick on front-left face */}
            <path d="M 104 100 L 160 126" stroke={INK} strokeWidth="2.5" />
            {/* Raised relief glyph mirrored on top face */}
            <g transform="translate(160 48) scale(-1 1) skewX(20) scale(1 0.56)">
              <text x="0" y="16" textAnchor="middle" fontFamily="'EB Garamond', Georgia, serif" fontWeight="600" fontSize="46" fill={INK}>
                A
              </text>
            </g>
            {/* Accent groove hint at base */}
            <path d="M 132 139 L 138 136 L 138 142 Z" fill={ACCENT} />
          </svg>
        </div>
      );

    case 'word-spacing':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="16" y1="126" x2="304" y2="126" stroke={GUIDE} strokeWidth="1" />
            <text x="122" y="126" textAnchor="end" fontFamily="var(--font-sans)" fontWeight="700" fontSize="58" fill={INK}>
              yazı
            </text>
            <text x="198" y="126" textAnchor="start" fontFamily="var(--font-sans)" fontWeight="700" fontSize="58" fill={INK}>
              dizgi
            </text>
            <rect x="128" y="66" width="64" height="60" fill={ACCENT} opacity="0.16" />
            <line x1="128" y1="54" x2="192" y2="54" stroke={ACCENT} strokeWidth="2.2" />
            <line x1="128" y1="47" x2="128" y2="61" stroke={ACCENT} strokeWidth="2.2" />
            <line x1="192" y1="47" x2="192" y2="61" stroke={ACCENT} strokeWidth="2.2" />
          </svg>
        </div>
      );

    case 'spacing':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="16" y1="132" x2="304" y2="132" stroke={GUIDE} strokeWidth="1" />
            <rect x="108" y="54" width="16" height="78" fill={ACCENT} opacity="0.16" />
            <rect x="174" y="54" width="16" height="78" fill={ACCENT} opacity="0.16" />
            <rect x="220" y="54" width="16" height="78" fill={ACCENT} opacity="0.16" />
            <text x="160" y="132" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="88" letterSpacing="10" fill={INK}>
              Harf
            </text>
          </svg>
        </div>
      );

    case 'point':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <rect x="78" y="38" width="154" height="106" fill="none" stroke={GUIDE} strokeWidth="1.2" strokeDasharray="4 4" />
            <text x="155" y="132" textAnchor="middle" fontFamily="var(--font-sans)" fontWeight="700" fontSize="118" fill={INK}>
              Aa
            </text>
            <line x1="252" y1="38" x2="252" y2="144" stroke={ACCENT} strokeWidth="2.2" />
            <line x1="244" y1="38" x2="260" y2="38" stroke={ACCENT} strokeWidth="2.2" />
            <line x1="244" y1="144" x2="260" y2="144" stroke={ACCENT} strokeWidth="2.2" />
            {mode === 'explore' && (
              <text x="266" y="96" fontFamily="var(--font-sans)" fontWeight="700" fontSize="16" fill={ACCENT}>
                16pt
              </text>
            )}
          </svg>
        </div>
      );

    case 'type-family':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 420 180" preserveAspectRatio="xMidYMid meet">
            <line x1="16" y1="134" x2="404" y2="134" stroke={GUIDE} strokeWidth="1" />
            <text x="74" y="134" textAnchor="middle" fontFamily="var(--font-sans)" style={{ fontVariationSettings: "'wght' 250", fontWeight: 250 }} fontSize="74" fill={INK}>
              Aa
            </text>
            <text x="210" y="134" textAnchor="middle" fontFamily="var(--font-sans)" style={{ fontVariationSettings: "'wght' 520", fontWeight: 520 }} fontSize="74" fill={INK}>
              Aa
            </text>
            <text x="346" y="134" textAnchor="middle" fontFamily="var(--font-sans)" style={{ fontVariationSettings: "'wght' 820", fontWeight: 820 }} fontSize="74" fill={INK}>
              Aa
            </text>
          </svg>
        </div>
      );

    case 'type-specimen':
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <rect x="38" y="20" width="244" height="140" rx="12" fill="rgba(255,255,255,0.45)" stroke={GUIDE} strokeWidth="1.2" />
            <text x="62" y="96" fontFamily="'EB Garamond', Georgia, serif" fontWeight="600" fontSize="84" fill={INK}>
              Aa
            </text>
            <text x="190" y="64" fontFamily="var(--font-sans)" fontWeight="650" fontSize="24" fill={INK}>
              Bb Cc
            </text>
            <text x="190" y="94" fontFamily="'EB Garamond', Georgia, serif" fontStyle="italic" fontWeight="600" fontSize="24" fill={ACCENT}>
              Dd Ee
            </text>
            <line x1="62" y1="116" x2="258" y2="116" stroke={GUIDE_SOFT} strokeWidth="1" />
            <text x="62" y="142" fontFamily="var(--font-sans)" fontWeight="500" fontSize="18" letterSpacing="2" fill={INK} opacity="0.72">
              0 1 2 3 4 5 6 7 8 9
            </text>
          </svg>
        </div>
      );

    case 'dash': {
      const barWidth = term.sample === '—' ? 156 : term.sample === '–' ? 88 : 42;
      const x1 = 160 - barWidth / 2;
      const x2 = 160 + barWidth / 2;
      return (
        <div className="specimen no-guides" aria-hidden="true">
          <svg className="typo-svg" viewBox="0 0 320 180" preserveAspectRatio="xMidYMid meet">
            <line x1="28" y1="90" x2="292" y2="90" stroke={GUIDE_SOFT} strokeWidth="1" strokeDasharray="4 4" />
            <rect x={x1} y="82" width={barWidth} height="16" rx="1.5" fill={INK} />
            <line x1={x1} y1="122" x2={x2} y2="122" stroke={ACCENT} strokeWidth="2" />
            <line x1={x1} y1="114" x2={x1} y2="130" stroke={ACCENT} strokeWidth="2" />
            <line x1={x2} y1="114" x2={x2} y2="130" stroke={ACCENT} strokeWidth="2" />
          </svg>
        </div>
      );
    }

    default: {
      const len = Array.from(term.sample).length;
      const sizeClass =
        len >= 5 ? 'is-long' : len >= 3 ? 'is-medium' : '';
      const fontClass = FONT_CLASS_MAP[variant] || '';
      const gridClass = variant === 'grid' ? 'is-grid' : '';
      const displayText = variant === 'ligature' ? '\uFB01' : term.sample;

      return (
        <div className={`specimen ${gridClass}`} aria-hidden="true">
          <SpecimenBaselineRow>
            <span className={`sample-text ${sizeClass} ${fontClass}`}>
              <SpecimenCapLine />
              {displayText}
            </span>
          </SpecimenBaselineRow>
        </div>
      );
    }
  }
}
