import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import type { QuestionPool, TermDataset } from '../src/types';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rawTerms = JSON.parse(readFileSync(resolve(__dirname, '../src/data/terms.json'), 'utf8')) as TermDataset;
const rawQuestions = JSON.parse(readFileSync(resolve(__dirname, '../src/data/questions.json'), 'utf8')) as QuestionPool;

const terms = rawTerms.terms;
const allIds = terms.map((t) => t.id);
const tavanQ = rawQuestions.visual.find((q) => q.id === 'q-v-uyumlama-tavan')!;

function todayKey(): string {
  const now = new Date();
  return (
    now.getFullYear() +
    '-' +
    String(now.getMonth() + 1).padStart(2, '0') +
    '-' +
    String(now.getDate()).padStart(2, '0')
  );
}

async function seedDb(
  page: Page,
  sessionObj: Record<string, unknown>,
  progressItems: Array<Record<string, unknown>> = []
) {
  await page.evaluate(
    async ({ session, items }) => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('tipografi-sozlugu-db', 1);
        req.onupgradeneeded = () => {
          const d = req.result;
          if (!d.objectStoreNames.contains('progress')) {
            d.createObjectStore('progress', { keyPath: 'termId' });
          }
          if (!d.objectStoreNames.contains('meta')) {
            d.createObjectStore('meta');
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(['meta', 'progress'], 'readwrite');
        tx.objectStore('meta').put(session, 'session');
        for (const item of items) {
          tx.objectStore('progress').put(item);
        }
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { session: sessionObj, items: progressItems }
  );
}

test('#10 ayrıntı panelinde yinelenen not gizlenir ve ilişkili terimde kaydırma sıfırlanır', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 600 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedDb(
    page,
    {
      currentDeckIds: allIds,
      deckIndex: 0,
      currentTermId: allIds[0],
      deckCompletedMessage: null,
      customDeckFilter: null,
      mode: 'explore',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: todayKey(),
      sessionInitialized: true,
    },
    [
      {
        termId: 'satirlama',
        saved: true,
        selfStatus: 'none',
        seen: true,
        discoveryXpAwarded: false,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 0,
        updatedAt: Date.now(),
      },
      {
        termId: 'uyumlama',
        saved: true,
        selfStatus: 'none',
        seen: true,
        discoveryXpAwarded: false,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 0,
        updatedAt: Date.now(),
      },
    ]
  );
  await page.reload();
  await page.locator('nav.bottom-nav button').nth(1).click();
  await page.waitForSelector('.tile-main');

  // Satırlama (notu tanımıyla aynı) -> .detail-note-box olmamalı
  await page.locator('.tile-main', { hasText: 'Satırlama' }).first().click();
  await page.waitForSelector('dialog.detail-sheet[open]');
  await expect(page.locator('.detail-note-box')).toHaveCount(0);
  await page.locator('.sheet-close').click();

  // Uyumlama -> aşağı kaydır ve ilişkili terime geç -> scrollTop === 0 olmalı
  await page.locator('.tile-main', { hasText: 'Uyumlama' }).first().click();
  await page.waitForSelector('dialog.detail-sheet[open]');
  await page.evaluate(() => {
    const d = document.querySelector('dialog.detail-sheet')!;
    d.scrollTop = 180;
  });
  const beforeScroll = await page.evaluate(
    () => document.querySelector('dialog.detail-sheet')!.scrollTop
  );
  expect(beforeScroll).toBeGreaterThan(20);

  await page.locator('.detail-related button').first().click();
  await page.waitForTimeout(100);
  const afterScroll = await page.evaluate(
    () => document.querySelector('dialog.detail-sheet')!.scrollTop
  );
  expect(afterScroll).toBe(0);
});

test('#11 bağlantısız terimin arka yüzünde ilişkili terimler bölümü gizlidir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedDb(page, {
    currentDeckIds: allIds,
    deckIndex: allIds.indexOf('degisken-yazitipi'),
    currentTermId: 'degisken-yazitipi',
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'explore',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: null,
    lastSessionDate: todayKey(),
    sessionInitialized: true,
  });
  await page.reload();
  await page.waitForSelector('.term-card');
  await page.locator('.action-circle.flip').click();
  await page.waitForTimeout(300);
  await expect(page.locator('.card-related')).toHaveCount(0);

  // Bağlantılı bir terimde (ör. agirlik -> koyuluk, yazi-tasarimcisi) görünür olmalı
  await seedDb(page, {
    currentDeckIds: allIds,
    deckIndex: allIds.indexOf('agirlik'),
    currentTermId: 'agirlik',
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'explore',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: null,
    lastSessionDate: todayKey(),
    sessionInitialized: true,
  });
  await page.reload();
  await page.waitForSelector('.term-card');
  await page.locator('.action-circle.flip').click();
  await page.waitForTimeout(300);
  await expect(page.locator('.card-related button')).toHaveCount(2);
});

test('#12 Hatırla modunda optik-boyut etiketsiz SVG ve maskeli metin gösterir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedDb(page, {
    currentDeckIds: allIds,
    deckIndex: allIds.indexOf('optik-boyut'),
    currentTermId: 'optik-boyut',
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'study',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: null,
    lastSessionDate: todayKey(),
    sessionInitialized: true,
  });
  await page.reload();
  await page.waitForSelector('.term-card');

  const src = await page.locator('img.specimen-svg-img').getAttribute('src');
  expect(src).toContain('specimens/optik-boyut-study.svg');

  const studyText = (await page.locator('.study-definition').textContent()) ?? '';
  expect(studyText.toLocaleLowerCase('tr-TR')).not.toContain('boyut');
});

test('#13 mini test TAVAN referansı düz metinle aynı genişliktedir ve kerning-av V harfini yaklaştırır', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedDb(page, {
    currentDeckIds: allIds,
    deckIndex: 0,
    currentTermId: allIds[0],
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'explore',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: {
      id: 'quiz-tavan-check',
      items: [{ question: tavanQ }],
      currentIndex: 0,
      completed: false,
      skipped: false,
      createdAt: Date.now(),
    },
    lastSessionDate: todayKey(),
    sessionInitialized: true,
  });
  await page.reload();
  await page.waitForSelector('.quiz-card');

  const metrics = await page.evaluate(async () => {
    await document.fonts.ready;
    const refEl = document.querySelector('.visual-reference-box .visual-specimen-word')!;
    const cs = getComputedStyle(refEl);
    const clone = document.createElement('span');
    clone.textContent = 'TAVAN';
    clone.style.cssText =
      `position:fixed;visibility:hidden;font-family:${cs.fontFamily};font-size:${cs.fontSize};` +
      `font-weight:${cs.fontWeight};font-variation-settings:${cs.fontVariationSettings};font-kerning:normal;`;
    document.body.appendChild(clone);
    const refW = refEl.getBoundingClientRect().width;
    const plainW = clone.getBoundingClientRect().width;
    clone.remove();

    const optWord = document.querySelectorAll('.visual-option-card .visual-specimen-word')[0];
    const optShift = optWord?.querySelector('span[style*="relative"]') as HTMLElement | null;
    const shiftLeft = optShift ? parseFloat(getComputedStyle(optShift).left || '0') : 0;

    return { refW, plainW, shiftLeft };
  });

  expect(Math.abs(metrics.refW - metrics.plainW)).toBeLessThanOrEqual(0.5);
  expect(metrics.shiftLeft).toBe(-5);
});

test('#14 ilişkili terim değerlendirmesi ve kişisel deste çıkışı ana destedeki kartı korur', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');

  // 3. karta (Satırlama) ilerle
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(420);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(420);
  const thirdTitle = (await page.locator('.term-title').first().textContent())?.trim();
  expect(thirdTitle).toBe('Satırlama');

  // İlişkili terim varsa arka yüzden atla ve değerlendir -> Satırlama'ya dönmeli
  await page.locator('.action-circle.flip').click();
  await page.waitForTimeout(300);
  const relatedBtn = page.locator('.card-related button').first();
  if ((await relatedBtn.count()) > 0) {
    await relatedBtn.click();
    await page.waitForTimeout(250);
    await page.locator('.action-circle.know').click();
    await page.waitForTimeout(450);
    expect((await page.locator('.term-title').first().textContent())?.trim()).toBe('Satırlama');
  }

  // Kişisel desteye gir ve "Ana deste" ile çık -> Satırlama korunmalı
  await page.locator('.bookmark-btn').click();
  await page.waitForTimeout(150);
  await page.locator('nav.bottom-nav button').nth(1).click();
  await page.waitForSelector('.button-dark-sm');
  await page.locator('.button-dark-sm').click();
  await page.waitForSelector('.deck-exit-btn');
  await page.locator('.deck-exit-btn').click();
  await page.waitForTimeout(250);
  expect((await page.locator('.term-title').first().textContent())?.trim()).toBe('Satırlama');
});

test('4 ekran boyutunda taşma olmadan render edilir', async ({ page }) => {
  const viewports = [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ];
  for (const vp of viewports) {
    await page.setViewportSize(vp);
    await page.goto('/');
    await page.waitForSelector('.term-card');
    const overflowX = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth
    );
    expect(overflowX, `${vp.width}x${vp.height} yatay taşma`).toBeLessThanOrEqual(1);
  }
});

test('numaralı çoklu tanımlarda 2. tanım alt satırdan başlar (arka yüz, Hatırla, ayrıntı paneli)', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');

  // 1) Eksen arka yüz
  await seedDb(page, {
    currentDeckIds: allIds,
    deckIndex: allIds.indexOf('eksen'),
    currentTermId: 'eksen',
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'explore',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: null,
    lastSessionDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });
  await page.reload();
  await page.waitForSelector('.term-card');
  await page.locator('.action-circle.flip').click();
  await page.waitForTimeout(400);

  const backSenses = page.locator('.back-definition .definition-sense');
  await expect(backSenses).toHaveCount(2);
  const backBox = await page.evaluate(() => {
    const els = document.querySelectorAll<HTMLElement>('.back-definition .definition-sense');
    const e1 = els[0];
    const e2 = els[1];
    return {
      d1: getComputedStyle(e1).display,
      d2: getComputedStyle(e2).display,
      r1Bottom: e1.offsetTop + e1.offsetHeight,
      r2Top: e2.offsetTop,
    };
  });
  expect(backBox.d1).toBe('block');
  expect(backBox.d2).toBe('block');
  expect(backBox.r2Top).toBeGreaterThan(backBox.r1Bottom);

  // 2) Roman Hatırla modu (.study-definition)
  await seedDb(page, {
    currentDeckIds: allIds,
    deckIndex: allIds.indexOf('roman'),
    currentTermId: 'roman',
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'study',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: null,
    lastSessionDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });
  await page.reload();
  await page.waitForSelector('.term-card');

  const studySenses = page.locator('.study-definition .definition-sense');
  await expect(studySenses).toHaveCount(2);
  const studyBox = await page.evaluate(() => {
    const els = document.querySelectorAll<HTMLElement>('.study-definition .definition-sense');
    const e1 = els[0];
    const e2 = els[1];
    return {
      d1: getComputedStyle(e1).display,
      d2: getComputedStyle(e2).display,
      r1Bottom: e1.offsetTop + e1.offsetHeight,
      r2Top: e2.offsetTop,
    };
  });
  expect(studyBox.d1).toBe('block');
  expect(studyBox.d2).toBe('block');
  expect(studyBox.r2Top).toBeGreaterThan(studyBox.r1Bottom);

  // 3) Ayrıntı paneli (.detail-text) — Destem üzerinden aç
  await seedDb(
    page,
    {
      currentDeckIds: allIds,
      deckIndex: allIds.indexOf('eksen'),
      currentTermId: 'eksen',
      deckCompletedMessage: null,
      customDeckFilter: null,
      mode: 'explore',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: todayKey(),
      sessionInitialized: true,
      swipeHintSeen: true,
    },
    [
      {
        termId: 'eksen',
        saved: true,
        selfStatus: null,
        seen: true,
        discoveryXpAwarded: false,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 0,
        updatedAt: Date.now(),
      },
    ]
  );
  await page.reload();
  await page.waitForSelector('.term-card');
  await page.locator('nav.bottom-nav button').nth(1).click();
  await page.waitForSelector('.tile-main');
  await page.locator('.tile-main', { hasText: 'Eksen' }).first().click();
  await page.waitForSelector('dialog.detail-sheet[open]');

  const detailSenses = page.locator('.detail-text .definition-sense');
  await expect(detailSenses).toHaveCount(2);
  const detailBox = await page.evaluate(() => {
    const els = document.querySelectorAll<HTMLElement>('.detail-text .definition-sense');
    const e1 = els[0];
    const e2 = els[1];
    return {
      d1: getComputedStyle(e1).display,
      d2: getComputedStyle(e2).display,
      r1Bottom: e1.offsetTop + e1.offsetHeight,
      r2Top: e2.offsetTop,
    };
  });
  expect(detailBox.d1).toBe('block');
  expect(detailBox.d2).toBe('block');
  expect(detailBox.r2Top).toBeGreaterThan(detailBox.r1Bottom);
});
