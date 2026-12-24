import { describe, expect, it } from 'vitest';
import { loadAppContent } from '../data/contentLoader';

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
  'gaga',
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
  'sans-serif',
  'serif',
  'tac',
  'tek-katli-yapi',
  'tepe',
  'terminal',
  'ters-vurgu',
  'top-terminal',
  'vernakuler-tipografi',
  'vurgu',
  'yay',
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

  it('assigns all 53 official TTT static SVG assets', () => {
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
      ['eski-bicem-rakamlar', 'oldstyle-nums'],
      ['genisleme', 'flare'],
      ['genislik', 'condensed-wide'],
      ['optik-boyut', 'optical-size'],
      ['cati', 'metric-capline'],
      ['buyuk-harf-yuksekligi', 'metric-capheight'],
      ['tasinabilir-yazi', 'movable-type'],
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
});
