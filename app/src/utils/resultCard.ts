import qrUrl from '../assets/tipografi-oyunu-qr.png';
import type { formatResult } from './shareResult';

async function loadImage(src: string) {
  const image = new Image();
  image.src = src;
  await image.decode();
  return image;
}

export async function createResultCard(result: ReturnType<typeof formatResult>): Promise<File> {
  const [logo, qr] = await Promise.all([
    loadImage(`${import.meta.env.BASE_URL}icons/ttt-logo.png`),
    loadImage(qrUrl),
    document.fonts.load('680 100px Geist', 'Tipografi şğ'),
  ]);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1920;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Çizim alanı açılamadı.');

  const styles = getComputedStyle(document.documentElement);
  const color = (name: string) => styles.getPropertyValue('--' + name).trim();
  const ink = color('ink');
  const orange = color('orange');

  const label = (text: string, x: number, y: number, size: number, weight: number,
    spacing = 0, align: CanvasTextAlign = 'left', maxWidth = 910) => {
    ctx.font = `${weight} ${size}px Geist, sans-serif`;
    ctx.letterSpacing = spacing + 'px';
    ctx.textAlign = align;
    ctx.fillStyle = ink;
    const width = ctx.measureText(text).width;
    if (width > maxWidth) {
      const ratio = maxWidth / width;
      ctx.font = `${weight} ${size * ratio}px Geist, sans-serif`;
      ctx.letterSpacing = spacing * ratio + 'px';
    }
    ctx.fillText(text, x, y);
  };

  const star = new Path2D('M0 -1 Q0.14 -0.14 1 0 Q0.14 0.14 0 1 Q-0.14 0.14 -1 0 Q-0.14 -0.14 0 -1Z');
  const sparkle = (x: number, y: number, size: number) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(size, size);
    ctx.fillStyle = orange;
    ctx.fill(star);
    ctx.restore();
  };

  ctx.fillStyle = color('paper');
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(logo, 90, 170, 88, 88);
  label('Türkçe Tipografi', 198, 207, 38, 680, -1.4);
  label('Topluluğu', 198, 248, 38, 680, -1.4);
  sparkle(918, 214, 73);
  sparkle(832, 256, 31);
  label(result.title, 540, 427, 119, 700, -3, 'center', 920);

  // Üç kart, ortadaki keşif sayısını çerçeveler.
  for (const [name, angle] of [['card-yazi', -0.105], ['card-dizgi', 0.105], ['card-anatomi', 0]] as const) {
    ctx.save();
    ctx.translate(540, 941);
    ctx.rotate(angle);
    ctx.fillStyle = color(name);
    ctx.beginPath();
    ctx.roundRect(-435, -378, 870, 756, 68);
    ctx.fill();
    ctx.restore();
  }

  label(result.count, 540, 853, 264, 670, -11, 'center', 784);
  label('terimi keşfettim', 540, 950, 69, 550, -1.9, 'center');
  ctx.fillStyle = 'rgba(37,38,32,0.24)';
  ctx.fillRect(176, 1031, 728, 3);
  if (result.accuracy) {
    label(result.accuracy, 170, 1217, 134, 680, -3.5, 'left', 315);
    label('test doğruluğu', 523, 1154, 48, 650, -1.5);
    label(result.answers, 523, 1216, 43, 470, -1, 'left', 398);
  } else {
    label('Henüz soru yanıtlamadım.', 540, 1196, 55, 540, -1.9, 'center', 736);
  }

  label('Sen kaçını', 90, 1562, 97, 680, -3, 'left', 490);
  label('biliyorsun?', 90, 1663, 97, 680, -3, 'left', 490);
  ctx.strokeStyle = orange;
  ctx.lineWidth = 14;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D('M610 1629 H703 M669 1595 L703 1629 L669 1663'));
  ctx.drawImage(qr, 744, 1466);

  // Chromium toBlob işlemini saniyelerce erteleyebiliyor. Sabit boyutlu kartı
  // burada bir kez kodlayıp önizleme, indirme ve paylaşımda aynı dosyayı kullan.
  const data = canvas.toDataURL('image/png').split(',')[1];
  if (!data) throw new Error('PNG oluşturulamadı.');
  const bytes = Uint8Array.from(atob(data), (char) => char.charCodeAt(0));
  return new File([bytes], 'tipografi-oyunu-cetelem.png', { type: 'image/png' });
}
