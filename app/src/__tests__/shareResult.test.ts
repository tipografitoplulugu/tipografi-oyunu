import { describe, expect, it } from 'vitest';
import { formatResult } from '../utils/shareResult';

describe('Paylaşım metni', () => {
  it('çeteledeki toplamları paylaşım metninde gösterir', () => {
    const result = formatResult({ discovered: 96, total: 96, accuracy: 84, answered: 38, correct: 32 });
    expect(result.text).toBe([
      'Tipografi Oyunu',
      '96/96 terimi keşfettim.',
      '%84 test doğruluğu · 38 soruda 32 doğru',
      'Sen kaçını biliyorsun?',
      'Türkçe Tipografi Topluluğu',
    ].join('\n'));
  });

  it('kart için sade adresi, kopyalama ve paylaşım için tam bağlantıyı verir', () => {
    const result = formatResult({ discovered: 96, total: 96, accuracy: 84, answered: 38, correct: 32 });
    expect(result.url).toBe('https://tipografitoplulugu.github.io/tipografi-oyunu/');
    expect(result.address).toBe('tipografitoplulugu.github.io/tipografi-oyunu');
  });

  it('test yokken yüzde uydurmaz, sıfır doğru varsa %0 gösterir', () => {
    const partial = { discovered: 4, total: 96, accuracy: null, answered: 0, correct: 0 };
    expect(formatResult(partial).text).toContain('4/96 terimi keşfettim.');
    expect(formatResult(partial).text).not.toMatch(/%|soruda/);
    expect(formatResult({ ...partial, answered: 2, accuracy: 0 }).text)
      .toContain('%0 test doğruluğu · 2 soruda 0 doğru');
  });
});
