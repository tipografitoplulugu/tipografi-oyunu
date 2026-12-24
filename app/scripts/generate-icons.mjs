import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootLogoPath = resolve(__dirname, '../../ttt-logo.png');
const outDir = resolve(__dirname, '../public/icons');
const publicLogoPath = resolve(outDir, 'ttt-logo.png');

const BG = '#111111';
const TILE = '#F7F7F5';

function buildFaviconSvg() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <rect width="512" height="512" rx="96" fill="${BG}" />
  <rect x="105" y="105" width="140" height="140" fill="${TILE}" />
  <rect x="267" y="105" width="140" height="140" fill="${TILE}" />
  <rect x="186" y="267" width="140" height="140" fill="${TILE}" />
  <path d="M132 162a43 43 0 0 0 86 0h-20a23 23 0 0 1-46 0z" fill="${BG}" />
  <circle cx="311" cy="175" r="16" fill="${BG}" />
  <circle cx="363" cy="175" r="16" fill="${BG}" />
  <path d="M236 306h42l-10 22a31 31 0 1 1-24 50l14-14a12 12 0 1 0 10-20h-16z" fill="${BG}" />
</svg>
`;
}

async function main() {
  await mkdir(outDir, { recursive: true });

  // Kök dizindeki özgün logoyu public/icons içine kopyala
  const logoBuffer = await sharp(rootLogoPath).png().toBuffer();
  await writeFile(publicLogoPath, logoBuffer);

  await writeFile(resolve(outDir, 'favicon.svg'), buildFaviconSvg(), 'utf8');

  await sharp(logoBuffer)
    .resize(192, 192, { fit: 'cover' })
    .png()
    .toFile(resolve(outDir, 'icon-192.png'));

  await sharp(logoBuffer)
    .resize(512, 512, { fit: 'cover' })
    .png()
    .toFile(resolve(outDir, 'icon-512.png'));

  // Maskelenebilir simge: #111111 tam zemin, içerik %80 güvenli alanda
  const maskableInner = await sharp(logoBuffer)
    .resize(Math.round(512 * 0.8), Math.round(512 * 0.8), { fit: 'contain' })
    .png()
    .toBuffer();

  await sharp({
    create: {
      width: 512,
      height: 512,
      channels: 4,
      background: { r: 17, g: 17, b: 17, alpha: 1 },
    },
  })
    .composite([{ input: maskableInner, gravity: 'center' }])
    .png()
    .toFile(resolve(outDir, 'icon-maskable-512.png'));

  await sharp(logoBuffer)
    .resize(180, 180, { fit: 'cover' })
    .png()
    .toFile(resolve(outDir, 'apple-touch-icon.png'));

  console.log('TTT logosundan PWA simgeleri oluşturuldu:', outDir);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
