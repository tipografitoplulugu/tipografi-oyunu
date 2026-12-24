export const TR_ALPHABET = [
  'A', 'B', 'C', 'Ç', 'D', 'E', 'F', 'G', 'Ğ', 'H',
  'I', 'İ', 'J', 'K', 'L', 'M', 'N', 'O', 'Ö', 'P',
  'R', 'S', 'Ş', 'T', 'U', 'Ü', 'V', 'Y', 'Z',
] as const;

const trCollator = new Intl.Collator('tr-TR', { sensitivity: 'variant' });

export function trLower(value: string): string {
  return value.toLocaleLowerCase('tr-TR');
}

export function trUpper(value: string): string {
  return value.toLocaleUpperCase('tr-TR');
}

/**
 * Türkçe I/ı ve İ/i ayrımını koruyan alt dize araması.
 * 'I' yalnızca 'ı'/'I' ile, 'İ' yalnızca 'i'/'İ' ile eşleşir.
 */
export function trIncludes(haystack: string, needle: string): boolean {
  const q = trLower(needle.trim());
  if (!q) return true;
  return trLower(haystack).includes(q);
}

export function trCompare(a: string, b: string): number {
  return trCollator.compare(a, b);
}

export function firstTurkishLetter(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return '';
  return trUpper(trimmed[0]);
}

export function formatSigned(value: number): string {
  if (value < 0) return `−${Math.abs(value)}`;
  if (value > 0) return `+${value}`;
  return '0';
}

export function padTwo(num: number): string {
  return String(num).padStart(2, '0');
}
