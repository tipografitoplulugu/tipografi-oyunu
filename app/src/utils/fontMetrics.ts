export interface FontMetricRatios {
  /** Taban çizgisinden büyük H tepesine oran (em cinsinden) */
  capHeightRatio: number;
  /** Taban çizgisinden küçük x tepesine oran (em cinsinden) */
  xHeightRatio: number;
  /** Taban çizgisinden küçük p altına oran (em cinsinden, pozitif değer) */
  descenderRatio: number;
  /** Gerçek font ölçüsü okundu mu? */
  measured: boolean;
}

const FALLBACK_RATIOS: FontMetricRatios = {
  capHeightRatio: 0.727,
  xHeightRatio: 0.545,
  descenderRatio: 0.21,
  measured: false,
};

/**
 * Kullanılan fontun (Geist) gerçek glif kutularından taban çizgisi, x-yüksekliği
 * ve büyük harf yüksekliği oranlarını hesaplar.
 */
export function measureFontMetrics(
  fontFamily = 'Geist, Arial, sans-serif',
  weight = 700
): FontMetricRatios {
  if (typeof document === 'undefined') {
    return FALLBACK_RATIOS;
  }

  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return FALLBACK_RATIOS;

    const size = 200;
    ctx.font = `${weight} ${size}px ${fontFamily}`;

    const hMetrics = ctx.measureText('H');
    const xMetrics = ctx.measureText('x');
    const pMetrics = ctx.measureText('p');

    const cap = hMetrics.actualBoundingBoxAscent;
    const xh = xMetrics.actualBoundingBoxAscent;
    const desc = pMetrics.actualBoundingBoxDescent;

    if (
      typeof cap === 'number' &&
      cap > 0 &&
      typeof xh === 'number' &&
      xh > 0
    ) {
      return {
        capHeightRatio: cap / size,
        xHeightRatio: xh / size,
        descenderRatio: typeof desc === 'number' && desc > 0 ? desc / size : FALLBACK_RATIOS.descenderRatio,
        measured: true,
      };
    }
  } catch {
    // Canvas ölçümü desteklenmiyorsa yedek oran kullan
  }

  return FALLBACK_RATIOS;
}
