import type { Term } from '../types';

export function hasDistinctNote(
  term: Pick<Term, 'definition' | 'card' | 'note'>
): boolean {
  const trimmedDef = term.definition.trim();
  const trimmedCard = term.card.trim();
  const trimmedNote = term.note.trim();
  return (
    trimmedNote.length > 0 &&
    trimmedNote !== trimmedDef &&
    trimmedNote !== trimmedCard &&
    !trimmedDef.includes(trimmedNote)
  );
}

function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function turkishCaseInsensitivePattern(candidate: string): string {
  return Array.from(candidate)
    .map((ch) => {
      const upper = ch.toLocaleUpperCase('tr');
      const lower = ch.toLocaleLowerCase('tr');
      if (upper === lower) return escapeRegExp(ch);
      return `[${escapeRegExp(lower)}${escapeRegExp(upper)}]`;
    })
    .join('');
}

export function fallbackMaskTermName(text: string, termName: string): string {
  const candidates = new Set<string>();
  const trimmed = termName.trim();
  if (trimmed) candidates.add(trimmed);

  const withoutParens = trimmed.replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s+/g, ' ').trim();
  if (withoutParens.length >= 2) {
    candidates.add(withoutParens);
  }

  const parenMatch = trimmed.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const inside = parenMatch[1].trim();
    if (inside.length >= 3) candidates.add(inside);
  }

  let result = text;
  const sorted = Array.from(candidates).sort((a, b) => b.length - a.length);
  for (const candidate of sorted) {
    const pattern = turkishCaseInsensitivePattern(candidate);
    const re = new RegExp(`(?<![A-Za-zÇĞİÖŞÜçğıöşü])${pattern}[A-Za-zÇĞİÖŞÜçğıöşü]*`, 'gu');
    result = result.replace(re, '____');
  }
  return result;
}

export function shouldHideStudyCategoryTag(
  term: Pick<Term, 'name' | 'category'>
): boolean {
  return (
    term.name.trim().toLocaleLowerCase('tr-TR') ===
    term.category.trim().toLocaleLowerCase('tr-TR')
  );
}

export function splitDefinitionItems(text: string): string[] {
  const trimmed = text.trim();
  if (!/^1\.\s/.test(trimmed)) return [trimmed];
  const parts = trimmed.split(/(?:\r?\n|\s+)(?=[2-9]\.\s)/);
  return parts.length > 1 ? parts.map((p) => p.trim()) : [trimmed];
}
