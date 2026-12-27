import type { SVGProps } from 'react';

type IconProps = SVGProps<SVGSVGElement>;

export function IconShare(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="M12 15V3m-4 4 4-4 4 4M6.5 10H5a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7a2 2 0 0 0-2-2h-1.5" />
    </svg>
  );
}

export function IconDownload(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="M12 3v12m-5-5 5 5 5-5M4 16v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
    </svg>
  );
}

export function IconLink(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="m9 15 6-6m-5-2 3-3a5 5 0 1 1 7 7l-3 3m-3 3-3 3a5 5 0 1 1-7-7l3-3" />
    </svg>
  );
}

export function IconSpark(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon nav-spark" aria-hidden="true" {...props}>
      <path d="M12 2l2.7 7.3L22 12l-7.3 2.7L12 22l-2.7-7.3L2 12l7.3-2.7z" />
    </svg>
  );
}

export function IconSearch(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <circle cx="10.5" cy="10.5" r="6.5" />
      <path d="m16 16 5 5" />
    </svg>
  );
}

export function IconCards(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <rect x="6" y="5" width="14" height="16" rx="3" />
      <path d="M15 2H6a3 3 0 0 0-3 3v11M10 10h6m-6 4h4" />
    </svg>
  );
}

export function IconChart(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="M5 20v-7m7 7V4m7 16V9" />
    </svg>
  );
}

export function IconSave(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="M6 3h12v18l-6-4-6 4z" />
    </svg>
  );
}

/** Kart çevirme hareketini gösteren sade 3B dönüş ikonu */
export function IconFlip(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <rect x="7" y="3.5" width="10" height="12" rx="2" />
      <path d="M4.5 14.5c-1.1.8-1.5 1.6-1.5 2.4 0 2 4 3.6 9 3.6s9-1.6 9-3.6c0-.8-.4-1.6-1.5-2.4" />
      <path d="M10.2 18.2 12.6 20.5 10.2 22.8" />
    </svg>
  );
}

export function IconArrowLeft(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="M19 12H5m6-6-6 6 6 6" />
    </svg>
  );
}

export function IconArrowRight(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="M5 12h14m-6-6 6 6-6 6" />
    </svg>
  );
}

export function IconClose(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="m6 6 12 12M6 18 18 6" />
    </svg>
  );
}

export function IconCheck(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="m5 12 4 4L19 6" />
    </svg>
  );
}

export function IconRepeat(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="M4 11a8 8 0 1 1 2 6M4 5v6h6" />
    </svg>
  );
}

export function IconDice(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <rect x="3" y="3" width="18" height="18" rx="4" />
      <path
        d="M7.5 7.5h.01m9 0h.01m-4.5 4.5h.01m-4.5 4.5h.01m9 0h.01"
        strokeWidth="3.5"
      />
    </svg>
  );
}

export function IconArrowUpRight(props: IconProps) {
  return (
    <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" {...props}>
      <path d="M6 18 18 6M6 6h12v12" />
    </svg>
  );
}
