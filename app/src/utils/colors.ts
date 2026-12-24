import type { Category } from '../types';

export function categoryColor(category: Category): string {
  switch (category) {
    case 'Dizgi':
      return '#EAD2BD';
    case 'Anatomi':
      return '#DFE6C8';
    case 'Yazı tasarımı':
      return '#DEDBF0';
    case 'Noktalama':
      return '#EDDBB4';
    default:
      return '#EAD2BD';
  }
}
