import { createRequire } from 'node:module';

// npm exec, ESLint ile ayrıştırıcıyı aynı geçici node_modules dizinine kurar.
const require = createRequire(process.argv[1] || import.meta.url);
const tsParser = require('@typescript-eslint/parser');

export default [
  { ignores: ['.vite/**', 'dist/**', 'dist-pages-check/**', 'test-results/**', 'playwright-report/**'] },
  {
    files: ['**/*.{js,mjs,ts,tsx}'],
    rules: {
      'constructor-super': 'error',
      'for-direction': 'error',
      'no-async-promise-executor': 'error',
      'no-compare-neg-zero': 'error',
      'no-cond-assign': 'error',
      'no-constant-binary-expression': 'error',
      'no-debugger': 'error',
      'no-dupe-else-if': 'error',
      'no-dupe-keys': 'error',
      'no-duplicate-case': 'error',
      'no-fallthrough': 'error',
      'no-unreachable': 'error',
      'no-unsafe-finally': 'error',
      'no-unsafe-optional-chaining': 'error',
      'no-sparse-arrays': 'error',
      'use-isnan': 'error',
      'valid-typeof': 'error',
    },
  },
  {
    files: ['**/*.{ts,tsx}'],
    languageOptions: { parser: tsParser },
  },
  {
    files: ['**/*.{js,mjs}'],
    rules: { 'no-undef': 'error', 'no-unused-vars': 'error', 'no-redeclare': 'error' },
  },
  {
    files: ['scripts/**/*.mjs', 'eslint.config.mjs'],
    languageOptions: { globals: { console: 'readonly', process: 'readonly' } },
  },
  {
    files: ['src/pwa/sw-template.js'],
    languageOptions: {
      globals: {
        self: 'readonly', caches: 'readonly', fetch: 'readonly', URL: 'readonly', Request: 'readonly',
        __PRECACHE_URLS__: 'readonly', __PRECACHE_INTEGRITY__: 'readonly',
      },
    },
  },
];
