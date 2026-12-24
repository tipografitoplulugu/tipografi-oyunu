import { describe, expect, it } from 'vitest';
import {
  firstTurkishLetter,
  trCompare,
  trIncludes,
  trLower,
  trUpper,
} from '../utils/turkish';

describe('Türkçe metin ve sıralama yardımcıları', () => {
  it('I/ı ve İ/i ayrımını doğru korur', () => {
    expect(trLower('IZGARA')).toBe('ızgara');
    expect(trLower('İÇ BOŞLUK')).toBe('iç boşluk');
    expect(trUpper('ızgara')).toBe('IZGARA');
    expect(trUpper('iç boşluk')).toBe('İÇ BOŞLUK');

    expect(trIncludes('Izgara', 'ızg')).toBe(true);
    expect(trIncludes('Izgara', 'izg')).toBe(false);
    expect(trIncludes('İç Boşluk', 'iç')).toBe(true);
    expect(trIncludes('İç Boşluk', 'ıç')).toBe(false);
  });

  it('Türkçe alfabesine göre sıralar ve baş harfi ayırır', () => {
    const words = ['İç Boşluk', 'Uyumlama', 'Izgara', 'Çanak', 'Harf', 'Üst Uzantı'];
    const sorted = [...words].sort(trCompare);
    expect(sorted).toEqual(['Çanak', 'Harf', 'Izgara', 'İç Boşluk', 'Uyumlama', 'Üst Uzantı']);
    expect(firstTurkishLetter('ızgara')).toBe('I');
    expect(firstTurkishLetter('iç boşluk')).toBe('İ');
  });
});
