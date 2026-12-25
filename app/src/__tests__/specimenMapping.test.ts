import { describe, expect, it } from 'vitest';
import { loadAppContent } from '../data/contentLoader';

const SPECIMEN_SVGS = import.meta.glob<string>('../../public/specimens/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const STATIC_SVG_TERM_IDS = [
  'aciklik',
  'ana-hat',
  'asma',
  'ayak',
  'bacak',
  'bag',
  'bitis',
  'boyun',
  'calkanti',
  'catal',
  'cift-katli-yapi',
  'cikis',
  'cikis-hatti',
  'cizgi',
  'damla-terminal',
  'diken',
  'dip',
  'dirsek',
  'diyakritik',
  'eklem',
  'eksen',
  'eski-bicem-rakamlar',
  'gaga',
  'genisleme',
  'glif',
  'govde',
  'goz',
  'ilmik',
  'incelme',
  'inis',
  'inis-hatti',
  'kanca',
  'kase',
  'kemer',
  'kirpma',
  'kol',
  'kontrast',
  'kopru',
  'koyuluk',
  'kulak',
  'kuyruk',
  'nokta',
  'oda',
  'omurga',
  'omuz',
  'optik-boyut',
  'sans-serif',
  'serif',
  'tac',
  'tasinabilir-yazi',
  'tek-katli-yapi',
  'tepe',
  'terminal',
  'ters-vurgu',
  'top-terminal',
  'vernakuler-tipografi',
  'vurgu',
  'yay',
  'yuz',
];

const INTERACTIVE_HERO_IDS = [
  'uyumlama',
  'harf-dosemesi',
  'satirlama',
  'degisken-yazitipi',
  'x-yuksekligi',
  'agirlik',
  'taban-hatti-zemin',
];

describe('specimen mapping regressions', () => {
  const { termsById } = loadAppContent();

  it('assigns all 59 official TTT static SVG assets', () => {
    for (const termId of STATIC_SVG_TERM_IDS) {
      const term = termsById[termId];
      expect(term, `Missing term: ${termId}`).toBeDefined();
      expect(term.interaction.type).toBe('static');
      expect(term.svgSpecimen, `Missing svgSpecimen for ${termId}`).toBe(`specimens/${termId}.svg`);
    }
  });

  it('keeps the 7 hero cards interactive without replacing them with static SVGs', () => {
    for (const termId of INTERACTIVE_HERO_IDS) {
      const term = termsById[termId];
      expect(term, `Missing term: ${termId}`).toBeDefined();
      expect(term.interaction.type, `${termId} should stay interactive`).not.toBe('static');
      expect(term.svgSpecimen, `${termId} should not set static svgSpecimen`).toBeUndefined();
    }
  });

  it('keeps authentic local-font / custom variants for terms without official SVGs', () => {
    const expectations: Array<[string, string]> = [
      ['levha-serif', 'slab'],
      ['roman', 'serif'],
      ['karaharf', 'blackletter'],
      ['egik', 'serif-italic'],
      ['sahte-egik', 'faux-italic'],
      ['ters-egik', 'backslant'],
      ['harfleme', 'script'],
      ['kisa-buyuk-harfler', 'small-caps'],
      ['genislik', 'condensed-wide'],
      ['cati', 'metric-capline'],
      ['buyuk-harf-yuksekligi', 'metric-capheight'],
      ['sozcuk-dosemesi', 'word-spacing'],
      ['doseme', 'spacing'],
      ['punto', 'point'],
      ['yaziyuzu', 'type-family'],
      ['yazi-numunesi', 'type-specimen'],
    ];

    for (const [termId, variant] of expectations) {
      const term = termsById[termId];
      expect(term, `Missing term: ${termId}`).toBeDefined();
      expect(term.interaction.type).toBe('static');
      expect(term.svgSpecimen).toBeUndefined();
      if (term.interaction.type === 'static') {
        expect(term.interaction.variant, `Wrong variant for ${termId}`).toBe(variant);
      }
    }
  });

  it('produces valid XML namespaces for all synced specimen SVGs', () => {
    for (const termId of STATIC_SVG_TERM_IDS) {
      const svg = SPECIMEN_SVGS[`../../public/specimens/${termId}.svg`];
      expect(svg, `Missing SVG asset for ${termId}.svg`).toBeDefined();
      const openTag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? '';
      expect(openTag, `Missing <svg> root tag in ${termId}.svg`).toContain(
        'xmlns="http://www.w3.org/2000/svg"'
      );
      if (/\bxlink:/i.test(svg)) {
        expect(openTag, `Missing xmlns:xlink in ${termId}.svg`).toContain(
          'xmlns:xlink="http://www.w3.org/1999/xlink"'
        );
      }
    }

    // clipPath içindeki transform'lu <rect>, bbox hesabını 0 0 kökenine çekmemeli
    const glifSvg = SPECIMEN_SVGS['../../public/specimens/glif.svg'];
    const viewBoxMatch = glifSvg.match(/viewBox="([^"]+)"/i);
    expect(viewBoxMatch, 'glif.svg viewBox eksik').toBeTruthy();
    const [vbX, vbY] = viewBoxMatch![1].trim().split(/\s+/).map(Number);
    expect(vbX, 'glif.svg viewBox minX clipPath rect nedeniyle 0 olmamalı').toBeGreaterThan(100);
    expect(vbY, 'glif.svg viewBox minY clipPath rect nedeniyle 0 olmamalı').toBeGreaterThan(20);
  });
});
