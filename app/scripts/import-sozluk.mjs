import { mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sozlukPath = resolve(__dirname, '../../sozluk.md');
const svgSourceDir = resolve(__dirname, '../../images-svg');
const svgOutDir = resolve(__dirname, '../public/specimens');
const quizSvgOutDir = resolve(__dirname, '../public/quiz');
const questionsPath = resolve(__dirname, '../src/data/questions.json');
const questionOverridesPath = resolve(__dirname, '../src/data/question-overrides.json');
const maskOverridesPath = resolve(__dirname, '../src/data/mask-overrides.json');
const generatedQuestionsPath = resolve(__dirname, '../src/data/generated-questions.json');
const outPath = resolve(__dirname, '../src/data/terms.json');

const STUDY_STRIP_OPACITY_LABELS = new Set(['optik-boyut', 'koyuluk']);

const SVG_SLUG_ALIASES = {
  sans: 'sans-serif',
  'taban-hatti': 'taban-hatti-zemin',
};

function normalizeSlug(raw) {
  return raw
    .normalize('NFC')
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function measureShapes(fragment) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const push = (x, y) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  };

  for (const m of fragment.matchAll(/<line\b([^>]*)\/?>/gi)) {
    const attrs = m[1];
    const g = (k) => parseFloat((attrs.match(new RegExp(`${k}="([^"]+)"`)) || [])[1]);
    push(g('x1'), g('y1'));
    push(g('x2'), g('y2'));
  }
  for (const m of fragment.matchAll(/<circle\b([^>]*)\/?>/gi)) {
    const attrs = m[1];
    const g = (k) => parseFloat((attrs.match(new RegExp(`${k}="([^"]+)"`)) || [])[1]);
    const cx = g('cx');
    const cy = g('cy');
    const r = g('r') || 0;
    push(cx - r, cy - r);
    push(cx + r, cy + r);
  }
  for (const m of fragment.matchAll(/<rect\b([^>]*)\/?>/gi)) {
    const attrs = m[1];
    const g = (k) => parseFloat((attrs.match(new RegExp(`${k}="([^"]+)"`)) || [])[1]);
    const x = g('x') || 0;
    const y = g('y') || 0;
    const w = g('width') || 0;
    const h = g('height') || 0;
    push(x, y);
    push(x + w, y + h);
  }
  for (const m of fragment.matchAll(/\bd="([^"]+)"/gi)) {
    const d = m[1];
    const tokens = d.match(/[a-zA-Z]|-?(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?/gi) || [];
    let cmd = '';
    let i = 0;
    let cx = 0;
    let cy = 0;
    const num = () => parseFloat(tokens[i++]);
    while (i < tokens.length) {
      if (/^[a-zA-Z]$/.test(tokens[i])) {
        cmd = tokens[i++];
        continue;
      }
      switch (cmd) {
        case 'M':
        case 'L':
        case 'T':
          cx = num();
          cy = num();
          push(cx, cy);
          if (cmd === 'M') cmd = 'L';
          break;
        case 'm':
        case 'l':
        case 't':
          cx += num();
          cy += num();
          push(cx, cy);
          if (cmd === 'm') cmd = 'l';
          break;
        case 'H':
          cx = num();
          push(cx, cy);
          break;
        case 'h':
          cx += num();
          push(cx, cy);
          break;
        case 'V':
          cy = num();
          push(cx, cy);
          break;
        case 'v':
          cy += num();
          push(cx, cy);
          break;
        case 'C': {
          const x1 = num();
          const y1 = num();
          const x2 = num();
          const y2 = num();
          const x = num();
          const y = num();
          push(x1, y1);
          push(x2, y2);
          push(x, y);
          cx = x;
          cy = y;
          break;
        }
        case 'c': {
          const x1 = cx + num();
          const y1 = cy + num();
          const x2 = cx + num();
          const y2 = cy + num();
          const x = cx + num();
          const y = cy + num();
          push(x1, y1);
          push(x2, y2);
          push(x, y);
          cx = x;
          cy = y;
          break;
        }
        case 'S':
        case 'Q': {
          const x1 = num();
          const y1 = num();
          const x = num();
          const y = num();
          push(x1, y1);
          push(x, y);
          cx = x;
          cy = y;
          break;
        }
        case 's':
        case 'q': {
          const x1 = cx + num();
          const y1 = cy + num();
          const x = cx + num();
          const y = cy + num();
          push(x1, y1);
          push(x, y);
          cx = x;
          cy = y;
          break;
        }
        case 'A':
          num();
          num();
          num();
          num();
          num();
          cx = num();
          cy = num();
          push(cx, cy);
          break;
        case 'a':
          num();
          num();
          num();
          num();
          num();
          cx += num();
          cy += num();
          push(cx, cy);
          break;
        default:
          i++;
      }
    }
  }
  return { minX, minY, maxX, maxY };
}

function computeSvgBBox(svg) {
  const withoutCanvas = svg.replace(/<rect\s+width="1500"\s+height="750"\s+fill="white"\s*\/>/i, '');

  const maskBounds = new Map();
  for (const m of withoutCanvas.matchAll(/<mask\b([^>]*)>/gi)) {
    const attrs = m[1];
    const id = (attrs.match(/\bid="([^"]+)"/) || [])[1];
    const g = (k) => parseFloat((attrs.match(new RegExp(`\\b${k}="([^"]+)"`)) || [])[1]);
    const mx = g('x');
    const my = g('y');
    const mw = g('width');
    const mh = g('height');
    if (id && Number.isFinite(mx) && Number.isFinite(my) && Number.isFinite(mw) && Number.isFinite(mh)) {
      maskBounds.set(id, { minX: mx, minY: my, maxX: mx + mw, maxY: my + mh });
    }
  }

  const cleaned = withoutCanvas
    .replace(/<mask[\s\S]*?<\/mask>/gi, '')
    .replace(/<clipPath[\s\S]*?<\/clipPath>/gi, '');

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const merge = (box) => {
    if (!Number.isFinite(box.minX) || !Number.isFinite(box.maxX) || box.maxX <= box.minX) return;
    if (!Number.isFinite(box.minY) || !Number.isFinite(box.maxY) || box.maxY <= box.minY) return;
    if (box.minX < minX) minX = box.minX;
    if (box.minY < minY) minY = box.minY;
    if (box.maxX > maxX) maxX = box.maxX;
    if (box.maxY > maxY) maxY = box.maxY;
  };

  const remaining = cleaned.replace(
    /<g\b[^>]*\bmask="url\(#([^)]+)\)"[^>]*>([\s\S]*?)<\/g>/gi,
    (_match, maskId, inner) => {
      const innerBox = measureShapes(inner);
      const bound = maskBounds.get(maskId);
      if (bound) {
        merge({
          minX: Math.max(innerBox.minX, bound.minX),
          minY: Math.max(innerBox.minY, bound.minY),
          maxX: Math.min(innerBox.maxX, bound.maxX),
          maxY: Math.min(innerBox.maxY, bound.maxY),
        });
      } else {
        merge(innerBox);
      }
      return '';
    }
  );

  merge(measureShapes(remaining));
  return { minX, minY, maxX, maxY };
}

function processSpecimenSvg(rawSvg) {
  // Sadece tam tuval beyaz arka planı kaldır; <mask> içindeki white rect'lere ve mask fill="black" alanlarına dokunma
  let svg = rawSvg
    .replace(/<rect\s+width="1500"\s+height="750"\s+fill="white"\s*\/>\s*/i, '')
    .replace(/fill="#121212"/gi, 'fill="#252620"')
    .replace(/<path\b[^>]*>/gi, (tag) => tag.replace(/fill="black"/gi, 'fill="#252620"'));

  const { minX, minY, maxX, maxY } = computeSvgBBox(svg);
  if (
    Number.isFinite(minX) &&
    Number.isFinite(minY) &&
    Number.isFinite(maxX) &&
    Number.isFinite(maxY) &&
    maxX > minX &&
    maxY > minY
  ) {
    const w = maxX - minX;
    const h = maxY - minY;
    const pad = Math.max(24, Math.round(Math.max(w, h) * 0.08));
    const vbX = Math.max(0, Math.floor(minX - pad));
    const vbY = Math.max(0, Math.floor(minY - pad));
    const vbMaxX = Math.min(1500, Math.ceil(maxX + pad));
    const vbMaxY = Math.min(750, Math.ceil(maxY + pad));
    const vbW = vbMaxX - vbX;
    const vbH = vbMaxY - vbY;
    svg = svg.replace(/<svg\b([^>]*)>/i, (_full, attrs) => {
      const extraXmlns = (attrs.match(/\bxmlns:[a-z0-9_-]+="[^"]+"/gi) || []).join(' ');
      const extra = extraXmlns ? ` ${extraXmlns}` : '';
      return `<svg width="${vbW}" height="${vbH}" viewBox="${vbX} ${vbY} ${vbW} ${vbH}" fill="none" xmlns="http://www.w3.org/2000/svg"${extra}>`;
    });
  }
  return svg;
}

// sozluk.md iç bağlantılarıyla (../slug/) birebir eşleşen özel slug haritası
const SPECIAL_SLUGS = {
  'Taban Hattı (Zemin)': 'taban-hatti-zemin',
  'Yazıtipi (Font)': 'yazitipi-font',
  'x-yüksekliği': 'x-yuksekligi',
  'Değişken Yazıtipi': 'degisken-yazitipi',
  'Harf Döşemesi': 'harf-dosemesi',
  'Sözcük Döşemesi': 'sozcuk-dosemesi',
  'Büyük Harf Yüksekliği': 'buyuk-harf-yuksekligi',
  'Çift Katlı Yapı': 'cift-katli-yapi',
  'Tek Katlı Yapı': 'tek-katli-yapi',
  'Kısa-büyük Harfler': 'kisa-buyuk-harfler',
  'Eski Biçem Rakamlar': 'eski-bicem-rakamlar',
  'Vernaküler Tipografi': 'vernakuler-tipografi',
  'Damla Terminal': 'damla-terminal',
  'Top Terminal': 'top-terminal',
  'Levha Serif': 'levha-serif',
  'Sans Serif': 'sans-serif',
  'Optik Boyut': 'optik-boyut',
  'Orta Tire': 'orta-tire',
  'Uzun Tire': 'uzun-tire',
  'Sahte Eğik': 'sahte-egik',
  'Ters Eğik': 'ters-egik',
  'Ters Vurgu': 'ters-vurgu',
  'Taşınabilir Yazı': 'tasinabilir-yazi',
  'Yazı Numunesi': 'yazi-numunesi',
  'Yazı Tasarımı': 'yazi-tasarimi',
  'Yazı Tasarımcısı': 'yazi-tasarimcisi',
  'Karakter Seti': 'karakter-seti',
  'Çıkış Hattı': 'cikis-hatti',
  'İniş Hattı': 'inis-hatti',
  'Ana Hat': 'ana-hat',
  'Büyük Harf': 'buyuk-harf',
  'Küçük Harf': 'kucuk-harf',
  'Kâse': 'kase',
  'Açıklık': 'aciklik',
  'Aşma': 'asma',
  'Ağırlık': 'agirlik',
  'Bağ': 'bag',
  'Bitiş': 'bitis',
  'Çalkantı': 'calkanti',
  'Çatal': 'catal',
  'Çatı': 'cati',
  'Çıkış': 'cikis',
  'Çizgi': 'cizgi',
  'Döşeme': 'doseme',
  'Eğik': 'egik',
  'Genişleme': 'genisleme',
  'Genişlik': 'genislik',
  'Gövde': 'govde',
  'Göz': 'goz',
  'İncelme': 'incelme',
  'İlmik': 'ilmik',
  'İniş': 'inis',
  'Kırpma': 'kirpma',
  'Köprü': 'kopru',
  'Taç': 'tac',
  'Yazı': 'yazi',
  'Yazıevi': 'yazievi',
  'Yazıyüzü': 'yaziyuzu',
  'Yüz': 'yuz',
};

function slugifyTurkish(name) {
  if (SPECIAL_SLUGS[name]) return SPECIAL_SLUGS[name];
  return name
    .replace(/\([^)]*\)/g, '')
    .trim()
    .toLocaleLowerCase('tr-TR')
    .replace(/ğ/g, 'g')
    .replace(/ü/g, 'u')
    .replace(/ş/g, 's')
    .replace(/ı/g, 'i')
    .replace(/İ/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ç/g, 'c')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const CATEGORY_MAP = {
  Dizgi: new Set([
    'uyumlama', 'harf-dosemesi', 'satirlama', 'dizgi', 'doseme', 'sozcuk-dosemesi',
    'punto', 'tasinabilir-yazi', 'yazi', 'yuz',
  ]),
  Anatomi: new Set([
    'aciklik', 'ana-hat', 'asma', 'ayak', 'bacak', 'bitis', 'boyun',
    'buyuk-harf-yuksekligi', 'catal', 'cati', 'cikis', 'cikis-hatti',
    'cift-katli-yapi', 'cizgi', 'damla-terminal', 'diken', 'dip', 'dirsek',
    'eklem', 'eksen', 'gaga', 'genisleme', 'govde', 'goz', 'ilmik', 'incelme',
    'inis', 'inis-hatti', 'kanca', 'kase', 'kemer', 'kol', 'kopru', 'kulak',
    'kuyruk', 'oda', 'omurga', 'omuz', 'taban-hatti-zemin', 'tek-katli-yapi',
    'tepe', 'terminal', 'top-terminal', 'x-yuksekligi', 'yay',
  ]),
  'Noktalama işareti': new Set([
    'diyakritik', 'nokta', 'orta-tire', 'tac', 'tire', 'uzun-tire',
  ]),
  'Yazı tasarımı': new Set([
    'agirlik', 'bag', 'buyuk-harf', 'calkanti', 'degisken-yazitipi', 'egik',
    'eski-bicem-rakamlar', 'genislik', 'glif', 'harfleme', 'karaharf',
    'karakter', 'karakter-seti', 'kirpma', 'kisa-buyuk-harfler', 'kontrast',
    'koyuluk', 'kucuk-harf', 'levha-serif', 'optik-boyut', 'roman',
    'sahte-egik', 'sans-serif', 'serif', 'ters-egik', 'ters-vurgu', 'vurgu',
    'yazi-tasarimi', 'yazi-tasarimcisi', 'yazitipi-font', 'yaziyuzu',
  ]),
  Genel: new Set([
    'tipografi', 'vernakuler-tipografi', 'yazi-numunesi', 'yazievi',
  ]),
};

export function resolveCategory(id, name) {
  const matches = [];
  for (const [cat, set] of Object.entries(CATEGORY_MAP)) {
    if (set.has(id)) matches.push(cat);
  }
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) {
    throw new Error(
      `CATEGORY_MAP içinde birden fazla kategoride tanımlı terim: "${name ?? id}" (${id}) -> ${matches.join(', ')}`
    );
  }
  throw new Error(
    `CATEGORY_MAP içinde kategorisi tanımlı olmayan terim: "${name ?? id}" (${id})`
  );
}

const SAMPLE_MAP = {
  aciklik: 'ch',
  'ana-hat': 'xh',
  agirlik: 'Aa',
  ayak: 'r',
  bacak: 'Kk',
  bag: 'fi',
  bitis: 'ce',
  boyun: 'g',
  'buyuk-harf': 'AB',
  'buyuk-harf-yuksekligi': 'HT',
  calkanti: 'e',
  catal: 'yV',
  cati: 'HE',
  cikis: 'dh',
  'cikis-hatti': 'Hh',
  'cift-katli-yapi': 'ag',
  cizgi: 'H',
  'damla-terminal': 'c',
  'degisken-yazitipi': 'Aa',
  diken: 'bG',
  dip: 'vW',
  dirsek: 'nl',
  diyakritik: 'çğş',
  dizgi: 'Aa',
  doseme: 'Harf',
  egik: 'Aa',
  eklem: 'P',
  eksen: 'o',
  'eski-bicem-rakamlar': '1894',
  gaga: 'ST',
  genisleme: 'I',
  genislik: 'AAA',
  glif: 'g',
  govde: 'd',
  goz: 'e',
  'harf-dosemesi': 'ARALIK',
  harfleme: 'Aa',
  incelme: 'u',
  ilmik: 'g',
  inis: 'jp',
  'inis-hatti': 'Pp',
  kanca: 'f',
  karaharf: 'Aa',
  karakter: 'A&',
  'karakter-seti': 'A–z',
  kase: 'ad',
  kemer: 'm',
  kirpma: 'M',
  'kisa-buyuk-harfler': 'TİPO',
  kol: 'FK',
  kontrast: 'oo',
  koyuluk: 'cc',
  kopru: 'AH',
  kulak: 'g',
  kuyruk: 'Qy',
  'kucuk-harf': 'ab',
  'levha-serif': 'Hh',
  nokta: 'ij',
  oda: 'ed',
  omuz: 'mn',
  omurga: 'S',
  'optik-boyut': 'Aa',
  'orta-tire': '–',
  punto: '16 pt',
  roman: 'Aa',
  'sahte-egik': 'Aa',
  'sans-serif': 'P',
  satirlama: 'Satır',
  serif: 'P',
  'sozcuk-dosemesi': 'yazı dizgi',
  'taban-hatti-zemin': 'Hpx',
  tac: 'ğĞ',
  'tasinabilir-yazi': 'A',
  'tek-katli-yapi': 'ag',
  tepe: 'A',
  terminal: 'c',
  'ters-egik': 'Aa',
  'ters-vurgu': 'TT',
  tipografi: 'Tt',
  tire: '-',
  'top-terminal': 'r',
  uyumlama: 'AV',
  'uzun-tire': '—',
  'vernakuler-tipografi': 'Aa',
  vurgu: 'oo',
  'x-yuksekligi': 'Hpx',
  yay: 'oh',
  yazi: 'Aa',
  yazievi: 'Tt',
  'yazi-numunesi': 'Aa Bb 123',
  'yazi-tasarimi': 'Ag',
  'yazi-tasarimcisi': 'Aa',
  'yazitipi-font': 'Aa',
  yaziyuzu: 'Aa',
  yuz: 'Aa',
  asma: 'Ho',
};

function buildInteraction(id) {
  switch (id) {
    case 'uyumlama':
      return {
        type: 'kerning',
        min: -24,
        max: 4,
        initial: -16,
        step: 1,
        pairIndex: 0,
        sampleNote: 'BİRAZ DAHA YAKIN',
      };
    case 'harf-dosemesi':
      return {
        type: 'tracking',
        min: -4,
        max: 14,
        initial: 0,
        step: 0.5,
      };
    case 'satirlama':
      return {
        type: 'leading',
        min: 1.0,
        max: 2.0,
        initial: 1.35,
        step: 0.05,
        lines: ['Çok dar veya', 'çok geniş satırlama', 'okunabilirliği etkiler.'],
      };
    case 'degisken-yazitipi':
    case 'agirlik':
      return {
        type: 'variable',
        axis: 'wght',
        min: 100,
        max: 900,
        initial: id === 'agirlik' ? 550 : 650,
        step: 10,
      };
    case 'x-yuksekligi':
    case 'taban-hatti-zemin':
      return {
        type: 'metrics',
        word: 'Hpx',
      };
    case 'levha-serif':
      return { type: 'static', variant: 'slab' };
    case 'serif':
    case 'roman':
    case 'cift-katli-yapi':
    case 'kulak':
    case 'ilmik':
    case 'boyun':
    case 'damla-terminal':
    case 'gaga':
    case 'bitis':
    case 'ayak':
    case 'diken':
    case 'incelme':
    case 'kanca':
    case 'kuyruk':
      return { type: 'static', variant: 'serif' };
    case 'egik':
      return { type: 'static', variant: 'serif-italic' };
    case 'top-terminal':
      return { type: 'static', variant: 'didone' };
    case 'karaharf':
      return { type: 'static', variant: 'blackletter' };
    case 'tek-katli-yapi':
      return { type: 'static', variant: 'single-storey' };
    case 'harfleme':
      return { type: 'static', variant: 'script' };
    case 'sahte-egik':
      return { type: 'static', variant: 'faux-italic' };
    case 'ters-egik':
      return { type: 'static', variant: 'backslant' };
    case 'bag':
      return { type: 'static', variant: 'ligature' };
    case 'calkanti':
      return { type: 'static', variant: 'swash' };
    case 'kisa-buyuk-harfler':
      return { type: 'static', variant: 'small-caps' };
    case 'eski-bicem-rakamlar':
      return { type: 'static', variant: 'oldstyle-nums' };
    case 'kontrast':
      return { type: 'static', variant: 'contrast' };
    case 'vurgu':
      return { type: 'static', variant: 'stress' };
    case 'eksen':
      return { type: 'static', variant: 'axis' };
    case 'ters-vurgu':
      return { type: 'static', variant: 'reverse-stress' };
    case 'dirsek':
      return { type: 'static', variant: 'bracket' };
    case 'kirpma':
      return { type: 'static', variant: 'ink-trap' };
    case 'genisleme':
      return { type: 'static', variant: 'flare' };
    case 'koyuluk':
      return { type: 'static', variant: 'grade' };
    case 'genislik':
      return { type: 'static', variant: 'condensed-wide' };
    case 'optik-boyut':
      return { type: 'static', variant: 'optical-size' };
    case 'asma':
      return { type: 'static', variant: 'overshoot' };
    case 'ana-hat':
      return { type: 'static', variant: 'metric-xline' };
    case 'cati':
      return { type: 'static', variant: 'metric-capline' };
    case 'buyuk-harf-yuksekligi':
      return { type: 'static', variant: 'metric-capheight' };
    case 'cikis':
    case 'cikis-hatti':
      return { type: 'static', variant: 'metric-ascender' };
    case 'inis':
    case 'inis-hatti':
      return { type: 'static', variant: 'metric-descender' };
    case 'tasinabilir-yazi':
      return { type: 'static', variant: 'movable-type' };
    case 'sozcuk-dosemesi':
      return { type: 'static', variant: 'word-spacing' };
    case 'doseme':
      return { type: 'static', variant: 'spacing' };
    case 'punto':
      return { type: 'static', variant: 'point' };
    case 'yaziyuzu':
      return { type: 'static', variant: 'type-family' };
    case 'yazi-numunesi':
      return { type: 'static', variant: 'type-specimen' };
    case 'tire':
    case 'orta-tire':
    case 'uzun-tire':
      return { type: 'static', variant: 'dash' };
    default:
      return { type: 'static', variant: 'default' };
  }
}

// İlk açılışta öne çıkarılacak etkileşimli vitrin sırası
const FEATURED_ORDER = [
  'uyumlama',
  'harf-dosemesi',
  'satirlama',
  'degisken-yazitipi',
  'x-yuksekligi',
  'govde',
  'agirlik',
  'taban-hatti-zemin',
];

function stripMarkdown(text) {
  return text
    // [metin](../slug/) -> metin
    .replace(/\[([^\]]+)\]\((?:\.\.\/[^)]+|https?:\/\/[^)]+)\)/g, '$1')
    // dipnot imleri [^1]
    .replace(/\[\^[^\]]+\]/g, '')
    // inline kod
    .replace(/`([^`]+)`/g, '$1')
    // kalın / eğik
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function makeShortCardText(definition) {
  const clean = definition.replace(/\s+/g, ' ').trim();
  if (clean.length <= 185) return clean;
  // İlk cümle sınırını bul
  const match = clean.match(/^(.{40,180}?[.!?])(?:\s|$)/);
  if (match) return match[1].trim();
  const cut = clean.slice(0, 175);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 80 ? cut.slice(0, lastSpace) : cut).trim()}…`;
}

function extractNote(noteLines, captionLine, fallbackDef) {
  if (noteLines.length > 0) {
    const joined = noteLines
      .map((line) => line.replace(/^>\s*/, '').replace(/^☞\s*/, '').trim())
      .filter(Boolean)
      .join(' ');
    const cleaned = stripMarkdown(joined);
    // İlk 1-2 cümleyi alıp kart arka yüzüne okunaklı sığdır
    if (cleaned.length <= 240) return cleaned;
    const sentences = cleaned.match(/[^.!?]+[.!?]+/g);
    if (sentences && sentences.length > 0) {
      let acc = sentences[0].trim();
      if (sentences[1] && acc.length + sentences[1].length + 1 <= 240) {
        acc = `${acc} ${sentences[1].trim()}`;
      }
      return acc;
    }
    return `${cleaned.slice(0, 220).trim()}…`;
  }
  if (captionLine) {
    return stripMarkdown(captionLine);
  }
  return makeShortCardText(fallbackDef);
}

function parseMarkdown(md) {
  const sections = md.split(/^### /m).slice(1);
  const terms = [];

  for (const rawSection of sections) {
    const lines = rawSection.split(/\r?\n/);
    const name = lines[0].trim();
    if (!name) continue;

    // Bölüm sonundaki --- ayırıcısını ve *Son Güncelleme* satırını dışla
    const bodyLines = [];
    for (const line of lines.slice(1)) {
      if (line.trim() === '---') break;
      if (line.trim().startsWith('*Son Güncelleme:')) break;
      bodyLines.push(line);
    }

    const fullSectionText = bodyLines.join('\n');
    const id = slugifyTurkish(name);

    // İç bağlantılardan related adaylarını çıkar
    const relatedCandidates = [];
    for (const m of fullSectionText.matchAll(/\.\.\/([a-z0-9-]+)\//g)) {
      const target = m[1];
      if (target !== id && !relatedCandidates.includes(target)) {
        relatedCandidates.push(target);
      }
    }

    let en = '';
    const noteLines = [];
    let captionLine = '';
    const defLines = [];
    let inReadingList = false;
    let passedImage = false;
    const engMatches = [];

    for (const rawLine of bodyLines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      // Dipnot tanımları
      if (/^\[\^[^\]]+\]:/.test(trimmed)) continue;
      // Okuma önerisi
      if (trimmed.startsWith('**Okuma önerisi:**')) {
        inReadingList = true;
        continue;
      }
      if (inReadingList) {
        if (trimmed.startsWith('- ')) continue;
        inReadingList = false;
      }
      // Görsel satırı
      if (trimmed.startsWith('![')) {
        passedImage = true;
        continue;
      }
      // Görsel altındaki tek satırlık italik açıklama
      if (passedImage && !captionLine && /^\*[^*].*[^*]\*$/.test(trimmed)) {
        captionLine = trimmed;
        passedImage = false;
        continue;
      }
      passedImage = false;

      // İngilizce karşılık
      if (/^\*\*İng\.\*\*/.test(trimmed) || /^\*\s+\*\*İng\.\*\*/.test(trimmed)) {
        const cleaned = stripMarkdown(trimmed.replace(/^\*\s+/, '').replace(/^\*\*İng\.\*\*/, '').trim());
        if (cleaned && !engMatches.includes(cleaned)) engMatches.push(cleaned);
        continue;
      }

      // ☞ Not bloğu
      if (trimmed.startsWith('>')) {
        noteLines.push(trimmed);
        continue;
      }

      // Örnek satırları (liste içi örnek)
      if (/^\*\s+\*\*Örnek:\*\*/.test(trimmed)) {
        continue;
      }

      // Madde tanımı
      defLines.push(trimmed.replace(/^\d+\.\s+/, (m) => m));
    }

    en = engMatches.join(' / ');
    const definition = stripMarkdown(defLines.join(' '));
    const card = makeShortCardText(definition);
    const note = extractNote(noteLines, captionLine, definition);
    const category = resolveCategory(id, name);
    const sample = SAMPLE_MAP[id] || Array.from(name).slice(0, 2).join('');
    const interaction = buildInteraction(id);

    terms.push({
      id,
      name,
      en,
      category,
      card,
      definition,
      note,
      sample,
      interaction,
      relatedCandidates,
    });
  }

  return terms;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SOFTENING_MAP = {
  k: '[kKğĞ]',
  K: '[kKğĞ]',
  p: '[pPbB]',
  P: '[pPbB]',
  ç: '[çÇcC]',
  Ç: '[çÇcC]',
  t: '[tTdD]',
  T: '[tTdD]',
};

const MASK_GENERIC_PARTS = new Set([
  'harf',
  'harfler',
  'harfi',
  'hatti',
  'hattı',
  'cizgi',
  'çizgi',
  'yazi',
  'yazı',
  'alan',
  'yapi',
  'yapı',
]);

function normalizeTurkishMaskStems(part) {
  const lower = part.toLocaleLowerCase('tr-TR');
  const stems = new Set([lower]);
  if (lower.endsWith('leri') || lower.endsWith('ları')) stems.add(lower.slice(0, -4));
  if (lower.endsWith('ler') || lower.endsWith('lar')) stems.add(lower.slice(0, -3));
  if (lower.length >= 6 && (lower.endsWith('me') || lower.endsWith('ma'))) {
    const verbRoot = lower.slice(0, -2);
    if (verbRoot.length >= 4 && verbRoot !== 'harfle') {
      stems.add(verbRoot);
    }
  }
  if (lower.endsWith('liği') || lower.endsWith('lığı')) {
    stems.add(lower.slice(0, -4) + (lower.endsWith('liği') ? 'lik' : 'lık'));
  }
  if (lower.endsWith('si') || lower.endsWith('sı') || lower.endsWith('su') || lower.endsWith('sü')) {
    const cut = lower.slice(0, -2);
    if (cut.length >= 4) stems.add(cut);
  }
  if (
    lower.length >= 5 &&
    (lower.endsWith('i') || lower.endsWith('ı') || lower.endsWith('u') || lower.endsWith('ü'))
  ) {
    stems.add(lower.slice(0, -1));
  }
  return Array.from(stems).filter((s) => s.length >= 3);
}

function buildTurkishMaskRegex(candidate) {
  const chars = Array.from(candidate);
  const pattern = chars
    .map((ch, idx) => {
      if (idx === chars.length - 1 && chars.length >= 3 && SOFTENING_MAP[ch]) {
        return SOFTENING_MAP[ch];
      }
      const upper = ch.toLocaleUpperCase('tr-TR');
      const lower = ch.toLocaleLowerCase('tr-TR');
      if (upper === lower) return escapeRegExp(ch);
      return `[${escapeRegExp(lower)}${escapeRegExp(upper)}]`;
    })
    .join('');
  return new RegExp(`(?<![A-Za-zÇĞİÖŞÜçğıöşü])${pattern}[A-Za-zÇĞİÖŞÜçğıöşü']*`, 'gu');
}

function stripLoneBlankSentences(text) {
  let out = text
    .replace(/(?:^|\s+)(?:\d+\.\s*)?____\s*[.!?]+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (/^1\.\s/.test(out) && !/\s2\.\s/.test(out)) {
    out = out.replace(/^1\.\s+/, '');
  }
  return out.trim();
}

function extractFirstSenseForQuiz(definition) {
  let clean = definition.replace(/\s+/g, ' ').trim();
  if (/^1\.\s/.test(clean)) {
    clean = clean.split(/\s+2\.\s+/)[0].replace(/^1\.\s+/, '').trim();
  }
  clean = clean.replace(/^[A-ZÇĞİÖŞÜ][^:.]{1,40}:\s+/, '').trim();
  return clean;
}

function maskTermInPrompt(text, termName, termId = '', maskOverrides = {}) {
  if (termId && typeof maskOverrides[termId] === 'string' && maskOverrides[termId].trim()) {
    return maskOverrides[termId].trim();
  }

  const candidates = new Set();
  const trimmed = termName.trim();
  if (trimmed) candidates.add(trimmed);

  const withoutParens = trimmed.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (withoutParens.length >= 2) candidates.add(withoutParens);

  const parenMatch = trimmed.match(/\(([^)]+)\)/);
  if (parenMatch && parenMatch[1].trim().length >= 3) {
    candidates.add(parenMatch[1].trim());
  }

  // Çok sözcüklü / tireli adların ayırt edici köklerini ve Türkçe ek çekimlerini de maskele
  const parts = withoutParens
    .split(/[\s-]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);

  for (const part of parts) {
    const lower = part.toLocaleLowerCase('tr-TR');
    if (parts.length > 1 && MASK_GENERIC_PARTS.has(lower)) continue;
    if (termId === 'ana-hat' && (lower === 'ana' || lower === 'hat')) continue;
    if (termId === 'taban-hatti-zemin' && lower === 'taban') continue;
    for (const stem of normalizeTurkishMaskStems(part)) {
      candidates.add(stem);
    }
  }

  let result = text;
  const sorted = Array.from(candidates).sort((a, b) => b.length - a.length);
  for (const candidate of sorted) {
    const re = buildTurkishMaskRegex(candidate);
    result = result.replace(re, (match) => {
      const ml = match.toLocaleLowerCase('tr-TR');
      const cl = candidate.toLocaleLowerCase('tr-TR');
      // İlgisiz sözcükleri koru
      if (cl === 'yüz' && ml.startsWith('yüzey')) return match;
      if (cl === 'bağ' && ml.startsWith('bağımsız')) return match;
      if (
        termId === 'yazi' &&
        (ml.startsWith('yazıyüz') || ml.startsWith('yazıtip') || ml.startsWith('yazıevi'))
      ) {
        return match;
      }
      return '____';
    });
  }
  return stripLoneBlankSentences(result.replace(/(?:____\s+)+____/g, '____'));
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function formatConceptPrompt(termId, fullFirstSense, maskedDef) {
  if (termId === 'buyuk-harf-yuksekligi') return `Boşluğu doldur: "${fullFirstSense}"`;
  if (termId === 'incelme') {
    return `Boşluğu doldur: "${maskedDef.replace(/\.$/, '')}a .......... denir."`;
  }
  if (termId === 'dirsek' || termId === 'gaga') {
    return `${maskedDef.replace(/\.$/, '')} aşağıdakilerden hangisidir?`;
  }
  if (termId === 'doseme') {
    const action = maskedDef.replace(/\.$/, '').toLocaleLowerCase('tr-TR');
    return `Aşağıdakilerden hangisi ${action} işlemini ifade eder?`;
  }
  return `Aşağıdaki tanım hangi tipografi terimine aittir? «${maskedDef}»`;
}

function generateMissingConceptQuestions(terms, manualConceptTermIds, maskOverrides, questionOverrides) {
  const byCategory = new Map();
  for (const term of terms) {
    if (!byCategory.has(term.category)) byCategory.set(term.category, []);
    byCategory.get(term.category).push(term);
  }

  const generated = [];
  for (const term of terms) {
    if (manualConceptTermIds.has(term.id)) continue;

    const override = questionOverrides[term.id];
    // Yazı kartı destede kalır. Aynı basım sorusu yalnızca Taşınabilir Yazı için sorulur.
    if (term.id === 'yazi' && !override) continue;
    const answer = override?.answer ?? term.name;
    const categoryPeers = (byCategory.get(term.category) || []).filter(
      (peer) => peer.id !== term.id && peer.name !== term.name
    );
    const seed = hashString(term.id);
    const distractors = [];
    const seenNames = new Set([term.name, answer]);
    const sortedPeers = [...categoryPeers].sort(
      (a, b) => hashString(`${term.id}:${a.id}`) - hashString(`${term.id}:${b.id}`)
    );
    for (const peer of sortedPeers) {
      if (seenNames.has(peer.name)) continue;
      seenNames.add(peer.name);
      distractors.push(peer.name);
      if (distractors.length >= 3) break;
    }
    if (distractors.length < 3) continue;

    const fullFirstSense = extractFirstSenseForQuiz(term.definition);
    const hasOverride =
      typeof maskOverrides[term.id] === 'string' && maskOverrides[term.id].trim().length > 0;
    const maskedDef = hasOverride
      ? maskOverrides[term.id].trim()
      : maskTermInPrompt(fullFirstSense, term.name, term.id, {});
    generated.push({
      id: `q-gen-${term.id}`,
      kind: 'concept',
      termId: term.id,
      isGenerated: true,
      // Elle düzenlenen soruların noktalı boşlukları ve noktalaması aynen korunur.
      prompt: override?.prompt ?? formatConceptPrompt(term.id, fullFirstSense, maskedDef),
      options: [
        { id: 'a', label: answer },
        { id: 'b', label: distractors[(seed + 0) % 3] },
        { id: 'c', label: distractors[(seed + 1) % 3] },
        { id: 'd', label: distractors[(seed + 2) % 3] },
      ],
      correctOptionId: 'a',
      explanation: fullFirstSense,
    });
  }

  return generated;
}

async function main() {
  const questionsOnly = process.argv.includes('--questions-only');
  const md = await readFile(sozlukPath, 'utf8');
  const parsed = parseMarkdown(md);
  const validIds = new Set(parsed.map((t) => t.id));
  const nameById = new Map(parsed.map((t) => [t.id, t.name]));
  const trCollator = new Intl.Collator('tr-TR', { sensitivity: 'variant' });

  // İki yönlü gerçek sozluk.md bağlantıları (K4: alfabetik dolgu yok)
  const incomingLinks = new Map();
  for (const t of parsed) incomingLinks.set(t.id, new Set());
  for (const t of parsed) {
    for (const targetId of t.relatedCandidates) {
      if (validIds.has(targetId) && targetId !== t.id) {
        incomingLinks.get(targetId).add(t.id);
      }
    }
  }

  // images-svg/ klasöründeki resmi TTT SVG'lerini temizleyip public/specimens/ ve (yalnızca aktif sorularda kullanılanları) public/quiz/ altına aktar
  const activeQuizImages = new Set();
  const manualConceptTermIds = new Set();
  if (existsSync(questionsPath)) {
    const qRaw = JSON.parse(await readFile(questionsPath, 'utf8'));
    for (const q of qRaw.concept || []) {
      if (typeof q.termId === 'string') {
        manualConceptTermIds.add(q.termId);
      }
      if (typeof q.image === 'string' && q.image.startsWith('quiz/')) {
        activeQuizImages.add(q.image.slice('quiz/'.length).toLowerCase());
      }
    }
  }

  const maskOverrides = existsSync(maskOverridesPath)
    ? JSON.parse(await readFile(maskOverridesPath, 'utf8'))
    : {};
  const questionOverrides = JSON.parse(await readFile(questionOverridesPath, 'utf8'));
  for (const [id, entry] of Object.entries(questionOverrides)) {
    if (!validIds.has(id) || manualConceptTermIds.has(id)) {
      throw new Error(`Otomatik soru için geçersiz terim: ${id}`);
    }
    if (typeof entry?.prompt !== 'string' || !entry.prompt.trim() ||
        (entry.answer !== undefined && (typeof entry.answer !== 'string' || !entry.answer.trim()))) {
      throw new Error(`Soru metni veya yanıt geçersiz: ${id}`);
    }
  }

  const svgById = new Map();
  const studySvgById = new Map();
  let syncedQuizSvgCount = 0;
  if (!questionsOnly && existsSync(svgSourceDir)) {
    await rm(svgOutDir, { recursive: true, force: true });
    await mkdir(svgOutDir, { recursive: true });
    await rm(quizSvgOutDir, { recursive: true, force: true });
    const entries = (await readdir(svgSourceDir)).filter((f) => f.toLowerCase().endsWith('.svg')).sort();
    for (const file of entries) {
      const rawSvg = await readFile(resolve(svgSourceDir, file), 'utf8');
      if (file.toLowerCase().startsWith('ttt-soru-')) {
        if (activeQuizImages.has(file.toLowerCase())) {
          await mkdir(quizSvgOutDir, { recursive: true });
          await writeFile(resolve(quizSvgOutDir, file), processSpecimenSvg(rawSvg), 'utf8');
          syncedQuizSvgCount++;
        }
        continue;
      }
      const rawSlug = normalizeSlug(file.replace(/\.svg$/i, '').replace(/^ttt-sozluk-/, ''));
      const termId = SVG_SLUG_ALIASES[rawSlug] || rawSlug;
      svgById.set(termId, processSpecimenSvg(rawSvg));
      if (STUDY_STRIP_OPACITY_LABELS.has(termId)) {
        const strippedRaw = rawSvg.replace(/<path\b[^>]*\bopacity="0\.3"[^>]*\/>\s*/gi, '');
        const processedStudy = processSpecimenSvg(strippedRaw);
        const remainingPaths = (processedStudy.match(/<path\b/g) || []).length;
        if (remainingPaths < 2) {
          throw new Error(`${termId}-study.svg içinde yeterli glif yolu kalmadı (${remainingPaths})`);
        }
        studySvgById.set(termId, processedStudy);
      }
    }
  }

  let syncedSvgCount = 0;
  const finalized = [];
  for (const t of parsed) {
    const outgoing = t.relatedCandidates.filter((rid) => validIds.has(rid) && rid !== t.id);
    const incoming = Array.from(incomingLinks.get(t.id) || []).sort((a, b) =>
      trCollator.compare(nameById.get(a) || a, nameById.get(b) || b)
    );
    const cleanRelated = [];
    for (const rid of [...outgoing, ...incoming]) {
      if (!cleanRelated.includes(rid)) cleanRelated.push(rid);
      if (cleanRelated.length >= 4) break;
    }

    const entry = {
      id: t.id,
      name: t.name,
      en: t.en,
      category: t.category,
      card: t.card,
      maskedCard: maskTermInPrompt(t.card, t.name, t.id, maskOverrides),
      definition: t.definition,
      note: t.note,
      sample: t.sample,
      interaction: t.interaction,
      related: cleanRelated,
    };

    if (t.interaction.type === 'static' && svgById.has(t.id)) {
      await writeFile(resolve(svgOutDir, `${t.id}.svg`), svgById.get(t.id), 'utf8');
      entry.svgSpecimen = `specimens/${t.id}.svg`;
      syncedSvgCount++;
      if (studySvgById.has(t.id)) {
        await writeFile(resolve(svgOutDir, `${t.id}-study.svg`), studySvgById.get(t.id), 'utf8');
        entry.studySvgSpecimen = `specimens/${t.id}-study.svg`;
      }
    }

    finalized.push(entry);
  }

  // Vitrin terimleri başa, kalanlar Türkçe alfabetik sırada
  const featuredIndex = (id) => {
    const i = FEATURED_ORDER.indexOf(id);
    return i === -1 ? 999 : i;
  };
  finalized.sort((a, b) => {
    const fa = featuredIndex(a.id);
    const fb = featuredIndex(b.id);
    if (fa !== fb) return fa - fb;
    return trCollator.compare(a.name, b.name);
  });

  const payload = {
    meta: {
      isDemo: false,
      version: '2.0.0',
      title: 'Tipografi Oyunu: Temel Terimler',
      sourceNote: 'Türkçe Tipografi Topluluğu — sozluk.md dosyasından üretilmiştir.',
    },
    terms: finalized,
  };

  if (!questionsOnly) {
    await writeFile(outPath, `${JSON.stringify(payload, null, 2)}\n`, 'utf8');
  }

  const generatedConcept = generateMissingConceptQuestions(
    finalized,
    manualConceptTermIds,
    maskOverrides,
    questionOverrides
  );
  await writeFile(
    generatedQuestionsPath,
    `${JSON.stringify({ concept: generatedConcept }, null, 2)}\n`,
    'utf8'
  );

  console.log(questionsOnly
    ? `${generatedConcept.length} otomatik soru güncellendi -> ${generatedQuestionsPath}`
    : `Toplam ${finalized.length} terim (${syncedSvgCount} özel SVG, ${syncedQuizSvgCount} soru SVG, ${generatedConcept.length} otomatik soru) aktarıldı -> ${outPath}`
  );
}

const isDirectRun =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  main().catch((err) => {
    console.error(err);
    process.exit(1);
  });
}
