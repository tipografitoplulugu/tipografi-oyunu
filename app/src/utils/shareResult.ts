// Adres değişirse karttaki sabit QR görselini de yenile.
export const GAME_URL = 'https://tipografitoplulugu.github.io/tipografi-oyunu/';

export interface ResultScore {
  discovered: number;
  total: number;
  accuracy: number | null;
  answered: number;
  correct: number;
}

export function formatResult(score: ResultScore) {
  const count = `${score.discovered}/${score.total}`;
  const accuracy = score.accuracy === null ? null : `%${score.accuracy}`;
  const answers = `${score.answered} soruda ${score.correct} doğru`;
  const title = 'Tipografi Oyunu';
  const invitation = 'Sen kaçını biliyorsun?';
  const text = [
    title,
    `${count} terimi keşfettim.`,
    ...(accuracy ? [`${accuracy} test doğruluğu · ${answers}`] : []),
    invitation,
    'Türkçe Tipografi Topluluğu',
  ].join('\n');
  return { title, count, accuracy, answers, text, clipboard: `${text}\n${GAME_URL}` };
}
