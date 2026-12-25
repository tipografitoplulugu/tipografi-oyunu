import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

function normalizeBase(raw?: string): string {
  if (!raw || raw.trim() === '' || raw.trim() === '/') {
    return '/';
  }
  let base = raw.trim();
  if (!base.startsWith('/')) base = `/${base}`;
  if (!base.endsWith('/')) base = `${base}/`;
  return base;
}

const STATIC_ICONS = [
  'icons/favicon.svg',
  'icons/ttt-logo.png',
  'icons/icon-192.png',
  'icons/icon-512.png',
  'icons/icon-maskable-512.png',
  'icons/apple-touch-icon.png',
];

function buildManifest(base: string): string {
  const manifest = {
    id: base,
    name: 'Tipografi Oyunu',
    short_name: 'Tipografi Oyunu',
    description:
      'Türkçe tipografi terimlerini etkileşimli örneklerle öğreten, çevrimdışı çalışan mobil PWA.',
    lang: 'tr',
    dir: 'ltr',
    start_url: base,
    scope: base,
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#EEEFE9',
    theme_color: '#EEEFE9',
    categories: ['education', 'design'],
    icons: [
      {
        src: `${base}icons/icon-192.png`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${base}icons/icon-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `${base}icons/icon-maskable-512.png`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
  };
  return JSON.stringify(manifest, null, 2);
}

function tipografiPwaPlugin(base: string): Plugin {
  return {
    name: 'tipografi-pwa-plugin',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const reqPath = req.url?.split('?')[0];
        if (reqPath === `${base}manifest.webmanifest` || reqPath === '/manifest.webmanifest') {
          res.setHeader('Content-Type', 'application/manifest+json; charset=utf-8');
          res.end(buildManifest(base));
          return;
        }
        next();
      });
    },
    generateBundle(_options, bundle) {
      const manifestSource = buildManifest(base);
      this.emitFile({
        type: 'asset',
        fileName: 'manifest.webmanifest',
        source: manifestSource,
      });

      const bundleFiles = Object.keys(bundle)
        .filter(
          (fileName) =>
            !fileName.endsWith('.map') && !fileName.endsWith('.woff') && fileName !== 'sw.js'
        )
        .sort();

      const specimensDir = resolve(__dirname, 'public/specimens');
      const specimenFiles = existsSync(specimensDir)
        ? readdirSync(specimensDir)
            .filter((fileName) => fileName.toLowerCase().endsWith('.svg'))
            .sort()
            .map((fileName) => `specimens/${fileName}`)
        : [];

      const quizDir = resolve(__dirname, 'public/quiz');
      const quizFiles = existsSync(quizDir)
        ? readdirSync(quizDir)
            .filter((fileName) => fileName.toLowerCase().endsWith('.svg'))
            .sort()
            .map((fileName) => `quiz/${fileName}`)
        : [];

      const precacheSet = new Set<string>([
        'index.html',
        'manifest.webmanifest',
        ...STATIC_ICONS,
        ...specimenFiles,
        ...quizFiles,
        ...bundleFiles,
      ]);

      const precacheUrls = Array.from(precacheSet).sort();

      const hash = createHash('sha256');
      hash.update(base);
      hash.update(manifestSource);
      for (const fileName of precacheUrls) {
        hash.update(fileName);
        const item = bundle[fileName];
        if (item) {
          if (item.type === 'chunk') hash.update(item.code);
          else if (typeof item.source === 'string') hash.update(item.source);
          else hash.update(item.source);
        } else {
          const publicFilePath = resolve(__dirname, 'public', fileName);
          if (existsSync(publicFilePath)) {
            hash.update(readFileSync(publicFilePath));
          }
        }
      }
      const cacheVersion = `tipografi-sozlugu-v${hash.digest('hex').slice(0, 10)}`;

      const templatePath = resolve(__dirname, 'src/pwa/sw-template.js');
      const swTemplate = readFileSync(templatePath, 'utf8');
      const swSource = swTemplate
        .replace('__CACHE_VERSION__', cacheVersion)
        .replace('__PRECACHE_URLS__', JSON.stringify(precacheUrls, null, 2));

      this.emitFile({
        type: 'asset',
        fileName: 'sw.js',
        source: swSource,
      });
    },
  };
}

export default defineConfig(() => {
  const base = normalizeBase(process.env.VITE_BASE_PATH);
  return {
    base,
    plugins: [react(), tipografiPwaPlugin(base)],
    ...(process.env.VITEST
      ? { server: { fs: { allow: [resolve(__dirname, '..')] } } }
      : {}),
    build: {
      outDir: 'dist',
      emptyOutDir: true,
      assetsInlineLimit: 0,
    },
  };
});
