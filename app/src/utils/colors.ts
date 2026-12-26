import type { Category } from '../types';

export function categoryColor(category: Category): string {
  switch (category) {
    case 'Dizgi':
      return '#EAD2BD';
    case 'Anatomi':
      return '#DFE6C8';
    case 'Yazı tasarımı':
      return '#DEDBF0';
    case 'Noktalama ve imler':
      return '#EDDBB4';
    case 'Genel':
      return '#D3E3E0';
    default:
      return '#EAD2BD';
  }
}
