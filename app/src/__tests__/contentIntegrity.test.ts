import { describe, expect, it } from 'vitest';
// @ts-expect-error ESM betik modülü (tip tanımı yok)
import { CATEGORY_MAP, resolveCategory } from '../../scripts/import-sozluk.mjs';
import rawGeneratedQuestions from '../data/generated-questions.json';
import rawMaskOverrides from '../data/mask-overrides.json';
import rawQuestionOverrides from '../data/question-overrides.json';
import rawQuestions from '../data/questions.json';
import { loadAppContent } from '../data/contentLoader';
import type { Term } from '../types';
import { categoryColor } from '../utils/colors';
import {
  hasDistinctNote,
  shouldHideStudyCategoryTag,
  splitDefinitionItems,
} from '../utils/termText';

const SOZLUK_FILES = import.meta.glob<string>('../../../sozluk.md', {
  query: '?raw',
  import: 'default',
  eager: true,
});

const SPECIMEN_SVGS = import.meta.glob<string>('../../public/specimens/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
});

function generatedPromptBody(q: { id: string; termId: string; prompt: string }): string {
  if (Object.hasOwn(rawQuestionOverrides, q.termId)) return q.prompt;
  let pattern = /«([\s\S]*)»/;
  if (q.termId === 'buyuk-harf-yuksekligi' || q.termId === 'incelme') {
    pattern = /^Boşluğu doldur: "(.+)"$/;
  }
  if (q.termId === 'dirsek' || q.termId === 'gaga') pattern = /^(.+) aşağıdakilerden hangisidir\?$/;
  if (q.termId === 'doseme') pattern = /^Aşağıdakilerden hangisi (.+) işlemini ifade eder\?$/;
  const match = q.prompt.match(pattern);
  expect(match, `${q.id} prompt biçimi geçersiz`).toBeTruthy();
  return match![1];
}

function slugifyTurkish(text: string): string {
  return text
    .toLocaleLowerCase('tr-TR')
    .replace(/ç/g, 'c')
    .replace(/ğ/g, 'g')
    .replace(/ı/g, 'i')
    .replace(/i̇/g, 'i')
    .replace(/ö/g, 'o')
    .replace(/ş/g, 's')
    .replace(/ü/g, 'u')
    .replace(/â/g, 'a')
    .replace(/î/g, 'i')
    .replace(/û/g, 'u')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function parseBidirectionalLinks(md: string): Map<string, Set<string>> {
  const sections = md.split(/^### /m).slice(1);
  const rawLinks = new Map<string, string[]>();
  const validIds = new Set<string>();

  for (const rawSection of sections) {
    const lines = rawSection.split(/\r?\n/);
    const name = lines[0]?.trim();
    if (!name) continue;
    const id = slugifyTurkish(name);
    validIds.add(id);

    const bodyLines: string[] = [];
    for (const line of lines.slice(1)) {
      if (line.trim() === '---' || line.trim().startsWith('*Son Güncelleme:')) break;
      bodyLines.push(line);
    }
    const text = bodyLines.join('\n');
    const out: string[] = [];
    for (const m of text.matchAll(/\.\.\/([a-z0-9-]+)\//g)) {
      if (m[1] !== id && !out.includes(m[1])) out.push(m[1]);
    }
    rawLinks.set(id, out);
  }

  const bidi = new Map<string, Set<string>>();
  for (const id of validIds) bidi.set(id, new Set());
  for (const [source, targets] of rawLinks.entries()) {
    for (const target of targets) {
      if (validIds.has(target) && target !== source) {
        bidi.get(source)!.add(target);
        bidi.get(target)!.add(source);
      }
    }
  }
  return bidi;
}

const GENERIC_PARTS = new Set([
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

function normalizeTurkishWordStem(part: string): string[] {
  const lower = part.toLocaleLowerCase('tr-TR');
  const stems = new Set<string>([lower]);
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

  const expanded: string[] = [];
  for (const st of stems) {
    if (st.length < 3) continue;
    expanded.push(st);
    const last = st[st.length - 1];
    if (st.length >= 4 && (last === 'k' || last === 'p' || last === 'ç' || last === 't')) {
      const softened =
        last === 'k' ? 'ğ' : last === 'p' ? 'b' : last === 'ç' ? 'c' : 'd';
      expanded.push(st.slice(0, -1) + softened);
    }
  }
  return Array.from(new Set(expanded));
}

function getDistinctiveStems(term: Term): string[] {
  const withoutParens = term.name.replace(/\([^)]*\)/g, ' ');
  const parts = withoutParens
    .split(/[\s-]+/)
    .map((p) => p.trim())
    .filter((p) => p.length >= 3);

  const stems = new Set<string>();
  for (const part of parts) {
    const lower = part.toLocaleLowerCase('tr-TR');
    // Tek kelimelik terimlerde (ör. "Yazı") jenerik filtreyi atla
    if (parts.length > 1 && GENERIC_PARTS.has(lower)) continue;
    // x-yüksekliği gibi bileşik adlarda "yüksekliği" kökü ayırt edicidir; genel "yüz" gibi özel durumlar ayrı test edilir
    if (term.id === 'ana-hat' && (lower === 'ana' || lower === 'hat')) continue;
    if (term.id === 'taban-hatti-zemin' && lower === 'taban') continue;
    for (const st of normalizeTurkishWordStem(part)) {
      stems.add(st);
    }
  }
  return Array.from(stems);
}

describe('Faz 3 içerik bütünlüğü ve sunum doğrulaması', () => {
  const { terms, termsById } = loadAppContent();

  it('#10 hasDistinctNote tanımıyla aynı/içerilen notları false, özgün notları true döndürür', () => {
    const dupTerms = terms.filter((t) => {
      const def = t.definition.trim();
      const note = t.note.trim();
      return note.length > 0 && (note === def || def.includes(note));
    });
    expect(dupTerms.length).toBeGreaterThanOrEqual(20);
    for (const t of dupTerms) {
      expect(hasDistinctNote(t), `${t.id} notu yinelenmiş`).toBe(false);
    }
    expect(hasDistinctNote(termsById['uyumlama'])).toBe(true);
    expect(hasDistinctNote(termsById['x-yuksekligi'])).toBe(true);
  });

  it('#11 (K4) ilişkili terimler yalnızca sozluk.md içindeki iki yönlü gerçek bağlantılardan oluşur', () => {
    const md = SOZLUK_FILES['../../../sozluk.md'];
    expect(md, 'sozluk.md okunamadı').toBeDefined();
    const bidi = parseBidirectionalLinks(md);

    let zeroLinkCount = 0;
    let connectedCount = 0;

    for (const term of terms) {
      const allowed = bidi.get(term.id) ?? new Set<string>();
      for (const relId of term.related) {
        expect(
          allowed.has(relId),
          `${term.id} -> ${relId} bağlantısı sozluk.md içinde iki yönden hiçbirinde yok (dolgu)`
        ).toBe(true);
      }
      if (allowed.size === 0) {
        zeroLinkCount += 1;
        expect(term.related, `${term.id} bağlantısız olmalı`).toEqual([]);
      } else {
        connectedCount += 1;
        expect(
          term.related.length,
          `${term.id} bağlantılı olduğu hâlde related boş`
        ).toBeGreaterThanOrEqual(1);
      }
    }

    expect(zeroLinkCount).toBe(34);
    expect(connectedCount).toBe(62);
  });

  it('#12 tüm 96 kartta maskeli metin tanımlı, tam sözcük sınırında ve ünsüz yumuşaması dâhil sızdırmaz', () => {
    const partialWordLeak = /[A-Za-zÇĞİÖŞÜçğıöşü]____|____[A-Za-zÇĞİÖŞÜçğıöşü]/u;

    for (const term of terms) {
      expect(term.maskedCard, `${term.id} için maskedCard eksik`).toBeTruthy();
      const masked = term.maskedCard!;
      expect(masked, `${term.id} içinde yarım maskelenmiş sözcük var: ${masked}`).not.toMatch(
        partialWordLeak
      );

      const stems = getDistinctiveStems(term);
      const words = masked.split(/[^A-Za-zÇĞİÖŞÜçğıöşü]+/).filter(Boolean);
      for (const stem of stems) {
        for (const w of words) {
          const wl = w.toLocaleLowerCase('tr-TR');
          // İstisna: "yüz" için ilgisiz "yüzey", "bağ" için "bağımsız", "yazı" için birleşik terim adları
          if (term.id === 'yuz' && wl.startsWith('yüzey')) continue;
          if (term.id === 'bag' && wl.startsWith('bağımsız')) continue;
          if (
            term.id === 'yazi' &&
            (wl.startsWith('yazıyüz') || wl.startsWith('yazıtip') || wl.startsWith('yazıevi'))
          ) {
            continue;
          }
          expect(
            wl.startsWith(stem),
            `${term.id} (${term.name}) maskedCard içinde "${w}" sözcüğü "${stem}" kökünü sızdırıyor: ${masked}`
          ).toBe(false);
        }
      }
    }

    // Bilinen spesifik kaçak kontrolleri
    expect(termsById['koyuluk'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('koyuluğ');
    expect(termsById['damla-terminal'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toMatch(
      /damla|terminal/
    );
    expect(termsById['inis-hatti'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('iniş');
    expect(termsById['cikis-hatti'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('çıkış');
    expect(termsById['buyuk-harf'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('büyük');
    expect(termsById['optik-boyut'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('boyut');
    expect(termsById['levha-serif'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('serif');
    expect(termsById['sans-serif'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('serif');
    expect(termsById['yuz'].maskedCard?.toLocaleLowerCase('tr-TR')).toContain('yüzey');
    expect(termsById['yuz'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('yazıyüzü');
  });

  it('#12 optik-boyut ve koyuluk için etiketsiz Hatırla SVG varlıkları üretilmiş ve geçerlidir', () => {
    for (const id of ['optik-boyut', 'koyuluk']) {
      const term = termsById[id];
      expect(term.studySvgSpecimen, `${id} studySvgSpecimen eksik`).toBe(
        `specimens/${id}-study.svg`
      );
      const svg = SPECIMEN_SVGS[`../../public/specimens/${id}-study.svg`];
      expect(svg, `${id}-study.svg bulunamadı`).toBeDefined();
      expect(svg).toContain('xmlns="http://www.w3.org/2000/svg"');
      expect(svg).not.toContain('opacity="0.3"');
      const pathCount = (svg.match(/<path\b/g) || []).length;
      expect(pathCount, `${id}-study.svg içinde yeterli glif yolu yok`).toBeGreaterThanOrEqual(2);
    }
  });

  it('splitDefinitionItems numaralı çoklu tanımları ayrı satırlara böler', () => {
    expect(splitDefinitionItems('1. Birinci anlam. 2. İkinci anlam.')).toEqual([
      '1. Birinci anlam.',
      '2. İkinci anlam.',
    ]);
    expect(splitDefinitionItems('1. Birinci. 2. İkinci. 3. Üçüncü.')).toEqual([
      '1. Birinci.',
      '2. İkinci.',
      '3. Üçüncü.',
    ]);
    expect(splitDefinitionItems('1. Tek anlam.')).toEqual(['1. Tek anlam.']);
    expect(splitDefinitionItems('Normal tek cümlelik tanım.')).toEqual([
      'Normal tek cümlelik tanım.',
    ]);

    const numberedIds = [
      'satirlama',
      'ayak',
      'eksen',
      'ilmik',
      'koyuluk',
      'omuz',
      'optik-boyut',
      'roman',
      'tipografi',
      'yazi',
      'yazitipi-font',
      'yuz',
    ];
    for (const id of numberedIds) {
      const parts = splitDefinitionItems(termsById[id].definition);
      expect(parts.length, `${id} tanımı bölünmedi`).toBeGreaterThanOrEqual(2);
      expect(parts[0]).toMatch(/^1\.\s/);
      expect(parts[1]).toMatch(/^2\.\s/);
    }
  });

  it('düzenlenen soruların metnini ve doğru yanıtını oyun içinde aynen korur', () => {
    const pool = loadAppContent().questions.concept;
    for (const [termId, edit] of Object.entries(rawQuestionOverrides)) {
      const question = pool.find((q) => q.id === `q-gen-${termId}`);
      expect(question?.prompt, termId).toBe(edit.prompt);
      const correct = question?.options.find((opt) => opt.id === question.correctOptionId);
      expect(correct?.label, termId).toBe('answer' in edit ? edit.answer : termsById[termId].name);
      expect(new Set(question?.options.map((o) => o.label)).size, termId).toBe(4);
    }
  });

  it('düzenlenen soruların noktalı boşluklarını özgün uzunluklarında gösterir', () => {
    const questions = loadAppContent().questions.concept;
    const dots = Object.fromEntries(questions
      .filter((q) => Object.hasOwn(rawQuestionOverrides, q.termId) && /\.{2,}/.test(q.prompt))
      .map((q) => [q.termId, q.prompt.match(/\.{2,}/g)?.map((run) => run.length)]));
    expect(dots).toEqual({
      'ayak': [9],
      'bacak': [11],
      'boyun': [19],
      'calkanti': [17],
      'catal': [15],
      'cift-katli-yapi': [13],
      'cikis-hatti': [24],
      'cizgi': [16],
      'diken': [12],
      'dip': [12],
      'egik': [7],
      'eklem': [11],
      'eksen': [12],
      'genislik': [12],
      'goz': [20],
      'ilmik': [16],
      'kanca': [11],
      'karakter': [11],
      'kemer': [12],
      'kisa-buyuk-harfler': [21],
      'kontrast': [21],
      'kopru': [13],
      'koyuluk': [24],
      'kuyruk': [12],
      'nokta': [14],
      'omurga': [14],
      'omuz': [11],
      'roman': [11],
      'tek-katli-yapi': [26],
      'tepe': [20],
      'terminal': [21],
      'tipografi': [24],
      'tire': [15],
      'top-terminal': [19],
      'vurgu': [12],
      'yazi-numunesi': [18],
      'yazi-tasarimcisi': [16],
      'yazievi': [14],
      'yazitipi-font': [16],
      'yuz': [16],
    });
  });

  it('Büyük Harf Yüksekliği sorusunda tanım çift tırnak içinde eksiksiz yazılır', () => {
    const question = rawGeneratedQuestions.concept.find((q) => q.termId === 'buyuk-harf-yuksekligi');
    expect(question?.prompt).toBe(
      'Boşluğu doldur: "Taban hattından büyük harf hattına kadar olan dikey mesafe."'
    );
  });

  it('Dirsek sorusu tanımı doğrudan soru cümlesi olarak sunar', () => {
    const question = rawGeneratedQuestions.concept.find((q) => q.termId === 'dirsek');
    expect(question?.prompt).toBe(
      'Serif ile gövde arasındaki bağlantıyı sağlayan, genellikle kavisli veya üçgen/kama şeklinde ara biçim aşağıdakilerden hangisidir?'
    );
  });

  it('Döşeme sorusu boşluk ayarlama işlemini sorar', () => {
    const question = rawGeneratedQuestions.concept.find((q) => q.termId === 'doseme');
    expect(question?.prompt).toBe(
      'Aşağıdakilerden hangisi harfler, sözcükler ve satırlar arasındaki boşluğun ayarlanması işlemini ifade eder?'
    );
  });

  it('Gaga sorusu tanımı doğrudan soru cümlesi olarak sunar', () => {
    const question = rawGeneratedQuestions.concept.find((q) => q.termId === 'gaga');
    expect(question?.prompt).toBe(
      'Karakterlerin uçlarında bulunan üçgen ya da kama biçimli çıkıntı aşağıdakilerden hangisidir?'
    );
  });

  it('İncelme sorusunda boşluk on nokta ile gösterilir', () => {
    const question = rawGeneratedQuestions.concept.find((q) => q.termId === 'incelme');
    expect(question?.prompt).toBe(
      'Boşluğu doldur: "Bir çizginin sonuna doğru giderek daraldığı kısıma .......... denir."'
    );
    expect(question?.options.find((opt) => opt.id === question.correctOptionId)?.label).toBe('İncelme');
  });

  it('#4 Hatırla modunda kategori etiketi terim adıyla aynıysa gizlenir ve fiil kökleri iki yerde de sızmaz', () => {
    expect(shouldHideStudyCategoryTag(termsById['dizgi'])).toBe(true);
    expect(shouldHideStudyCategoryTag(termsById['yazi-tasarimi'])).toBe(true);
    for (const term of terms) {
      if (term.id === 'dizgi' || term.id === 'yazi-tasarimi') continue;
      expect(shouldHideStudyCategoryTag(term), `${term.id} etiketi gizlenmemeli`).toBe(false);
      expect(term.category.toLocaleLowerCase('tr-TR')).not.toBe(
        term.name.toLocaleLowerCase('tr-TR')
      );
    }

    const genById = new Map(rawGeneratedQuestions.concept.map((q) => [q.termId, q]));
    const overrides = rawMaskOverrides as Record<string, string>;

    for (const [id, text] of Object.entries(overrides)) {
      expect(termsById[id].maskedCard, `${id} maskedCard override uyuşmuyor`).toBe(text);
      const gq = genById.get(id);
      if (gq && !Object.hasOwn(rawQuestionOverrides, id)) {
        const expected = id === 'incelme' ? text.replace(/\.$/, 'a .......... denir.') : text;
        expect(generatedPromptBody(gq), `${id} üretilen soru override uyuşmuyor`).toBe(expected);
      }
    }

    // Düzenlenen bileşik terimlerde tanım, adın bir parçasını ipucu olarak içerebilir.
    const allowedWords: Record<string, string[]> = {
      'cikis-hatti': ['çıkışa'],
      'inis-hatti': ['inişe'],
      'kucuk-harf': ['küçük'],
      'sozcuk-dosemesi': ['sözcükler'],
      'tek-katli-yapi': ['tek'],
      'kisa-buyuk-harfler': ['büyük'],
    };
    for (const q of rawGeneratedQuestions.concept) {
      const term = termsById[q.termId];
      const body = generatedPromptBody(q);
      const stems = getDistinctiveStems(term);
      const words = body.split(/[^A-Za-zÇĞİÖŞÜçğıöşü]+/).filter(Boolean);
      for (const stem of stems) {
        for (const w of words) {
          const wl = w.toLocaleLowerCase('tr-TR');
          if (allowedWords[term.id]?.includes(wl)) continue;
          if (term.id === 'buyuk-harf-yuksekligi' && wl === 'büyük') continue;
          if (term.id === 'yuz' && wl.startsWith('yüzey')) continue;
          if (term.id === 'bag' && wl.startsWith('bağımsız')) continue;
          if (
            term.id === 'yazi' &&
            (wl.startsWith('yazıyüz') || wl.startsWith('yazıtip') || wl.startsWith('yazıevi'))
          ) {
            continue;
          }
          expect(
            wl.startsWith(stem),
            `${term.id} üretilen soru "${w}" sözcüğü "${stem}" kökünü sızdırıyor: ${body}`
          ).toBe(false);
        }
      }
    }

    expect(termsById['genisleme'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('genişle');
    expect(termsById['incelme'].maskedCard?.toLocaleLowerCase('tr-TR')).not.toContain('incel');
    expect(genById.get('genisleme')?.prompt.toLocaleLowerCase('tr-TR')).not.toContain('genişle');
    expect(genById.get('incelme')?.prompt.toLocaleLowerCase('tr-TR')).not.toContain('incel');
  });

  it('#5 üretilen sorular ve açıklamalar kesilmez, numara/etiket/tek-boşluklu cümle içermez', () => {
    const loneBlankSentence = /(?:^|[.!?«]\s*|\d+\.\s*)____\s*[.!?]+/;

    for (const term of terms) {
      expect(term.maskedCard, `${term.id} maskedCard boşluklu cümle: ${term.maskedCard}`).not.toMatch(
        loneBlankSentence
      );
    }

    for (const q of rawGeneratedQuestions.concept) {
      const body = generatedPromptBody(q);

      const prompt = q.prompt.replace(/ \.{7,26} /g, ' ');
      expect(prompt, `${q.id} prompt … içeriyor`).not.toMatch(/…|\.\.\./);
      expect(body, `${q.id} prompt numara ile başlıyor: ${body}`).not.toMatch(/^\d+\.\s/);
      expect(body, `${q.id} prompt etiket ile başlıyor: ${body}`).not.toMatch(
        /^[A-ZÇĞİÖŞÜ][^:.]{1,40}:\s+/
      );
      expect(body, `${q.id} prompt tek boşluklu cümle içeriyor: ${body}`).not.toMatch(
        loneBlankSentence
      );

      expect(q.explanation, `${q.id} açıklama … içeriyor`).not.toMatch(/…|\.\.\./);
      expect(q.explanation, `${q.id} açıklama maskelenmiş`).not.toContain('____');
      expect(q.explanation, `${q.id} açıklama numara ile başlıyor`).not.toMatch(/^\d+\.\s/);
      expect(q.explanation, `${q.id} açıklama etiket ile başlıyor`).not.toMatch(
        /^[A-ZÇĞİÖŞÜ][^:.]{1,40}:\s+/
      );
    }
  });

  it('kategoriler (Genel, Yazı tasarımı, Noktalama işareti, Anatomi) ve sıkı CATEGORY_MAP doğrudur', () => {
    // 1. Genel kategorisi ve rengi
    for (const id of ['vernakuler-tipografi', 'tipografi', 'yazi-numunesi', 'yazievi']) {
      expect(termsById[id]?.category, `${id} Genel olmalı`).toBe('Genel');
    }
    expect(categoryColor('Genel' as Term['category'])).toBe('#D3E3E0');

    // 2. karakter ve karakter-seti -> Yazı tasarımı
    expect(termsById['karakter']?.category).toBe('Yazı tasarımı');
    expect(termsById['karakter-seti']?.category).toBe('Yazı tasarımı');

    // 3. Noktalama / Noktalama ve imler -> Noktalama işareti
    for (const id of ['diyakritik', 'nokta', 'orta-tire', 'tac', 'tire', 'uzun-tire']) {
      expect(termsById[id]?.category, `${id} Noktalama işareti olmalı`).toBe('Noktalama işareti');
    }
    expect(
      terms.some(
        (t) =>
          (t.category as string) === 'Noktalama' ||
          (t.category as string) === 'Noktalama ve imler'
      )
    ).toBe(false);
    expect(categoryColor('Noktalama işareti' as Term['category'])).toBe('#EDDBB4');

    // 4. Anatomi açıkça tanımlı, tüm 96 terim tekil olarak CATEGORY_MAP içinde
    const map = CATEGORY_MAP as Record<string, Set<string>>;
    expect(map['Anatomi'] instanceof Set).toBe(true);
    expect(map['Anatomi'].size).toBe(45);
    const seen = new Map<string, string>();
    for (const [cat, set] of Object.entries(map)) {
      for (const id of set) {
        expect(seen.has(id), `${id} hem "${seen.get(id)}" hem "${cat}" içinde`).toBe(false);
        seen.set(id, cat);
      }
    }
    expect(seen.size).toBe(96);
    for (const term of terms) {
      expect(seen.has(term.id), `${term.id} CATEGORY_MAP içinde eksik`).toBe(true);
      expect(resolveCategory(term.id, term.name)).toBe(term.category);
    }

    // Listede olmayan terim sessizce Anatomi olmaz, hata fırlatır
    expect(() => resolveCategory('bilinmeyen-terim', 'Bilinmeyen Terim')).toThrow(
      /Bilinmeyen Terim/
    );

    // 5. Hiçbir terim sorusunu kaybetmemeli (üretilen 75, toplam 96/96)
    expect(rawGeneratedQuestions.concept).toHaveLength(75);
    const covered = new Set<string>([
      ...rawQuestions.concept.map((q) => q.termId),
      ...rawQuestions.visual.map((q) => q.termId),
      ...rawGeneratedQuestions.concept.map((q) => q.termId),
    ]);
    expect(covered.size).toBe(96);
    for (const term of terms) {
      expect(covered.has(term.id), `${term.id} için soru eksik`).toBe(true);
    }
  });

  it('Satırlama kartındaki örnek cümle güncel metni içerir', () => {
    const satirlama = termsById['satirlama'];
    expect(satirlama.interaction.type).toBe('leading');
    if (satirlama.interaction.type === 'leading') {
      expect(satirlama.interaction.lines?.join(' ')).toBe(
        'Çok dar veya çok geniş satırlama okunabilirliği etkiler.'
      );
    }
  });
});
