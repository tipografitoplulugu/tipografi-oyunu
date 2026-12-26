import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import type { QuestionPool, TermDataset } from '../src/types';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rawTerms = JSON.parse(
  readFileSync(resolve(__dirname, '../src/data/terms.json'), 'utf8')
) as TermDataset;
const rawGenerated = JSON.parse(
  readFileSync(resolve(__dirname, '../src/data/generated-questions.json'), 'utf8')
) as Pick<QuestionPool, 'concept'>;
const allIds = rawTerms.terms.map((t) => t.id);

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
  session: Record<string, unknown>,
  progressItems: Array<Record<string, unknown>> = []
) {
  await page.evaluate(
    async ({ s, items }) => {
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
        tx.objectStore('meta').put(s, 'session');
        for (const item of items) tx.objectStore('progress').put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { s: session, items: progressItems }
  );
}

test('#1 P0: 96 kartın tamamı 4 ekran boyutunda Hatırla modunda kesilmeden sığar', async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.clock.install();

  const viewports = [
    { width: 320, height: 568 },
    { width: 375, height: 667 },
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ];

  await page.goto('/');
  await page.waitForSelector('.term-card');

  for (const vp of viewports) {
    await page.setViewportSize(vp);
    await seedDb(page, {
      currentDeckIds: allIds,
      deckIndex: 0,
      currentTermId: allIds[0],
      deckCompletedMessage: null,
      customDeckFilter: null,
      mode: 'study',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: todayKey(),
      deckOrderDate: todayKey(),
      sessionInitialized: true,
      swipeHintSeen: true,
    });
    await page.reload();
    await page.waitForSelector('.study-definition');

    const failures: string[] = [];
    const seen = new Set<string>();

    for (let step = 0; step < 100 && seen.size < allIds.length; step += 1) {
      if (await page.locator('.quiz-skip-btn').isVisible()) {
        await page.locator('.quiz-skip-btn').click();
        await page.waitForSelector('.study-definition');
      }

      const info = await page.evaluate(() => {
        const backTitle = document.querySelector('.card-back .term-title')?.textContent?.trim() ?? '';
        const sd = document.querySelector('.study-definition') as HTMLElement | null;
        const wrap = document.querySelector('.study-definition-wrap') as HTMLElement | null;
        const front = document.querySelector('.card-front') as HTMLElement | null;
        if (!sd || !wrap || !front) {
          return { title: backTitle, missing: true, overflow: 0, wrapOverflow: 0, ch: 0, sh: 0 };
        }
        const wrapRect = wrap.getBoundingClientRect();
        const frontRect = front.getBoundingClientRect();
        return {
          title: backTitle,
          missing: false,
          overflow: sd.scrollHeight - sd.clientHeight,
          wrapOverflow: wrapRect.bottom - frontRect.bottom,
          ch: sd.clientHeight,
          sh: sd.scrollHeight,
        };
      });

      if (info.missing) {
        failures.push(`Eksik .study-definition (${info.title})`);
      } else {
        seen.add(info.title);
        if (info.overflow > 4 || info.wrapOverflow > 1) {
          failures.push(
            `${info.title}: scrollOverflow=${info.overflow}px (ch=${info.ch}, sh=${info.sh}), wrapOverflow=${info.wrapOverflow.toFixed(1)}px`
          );
        }
      }

      await page.keyboard.press('ArrowRight');
      await page.clock.fastForward(400);
      await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
    }

    expect(seen.size, `${vp.width}x${vp.height} tüm 96 kart gezilmedi`).toBe(allIds.length);
    expect(
      failures,
      `${vp.width}x${vp.height} kesilen/taşan Hatırla kartları (${failures.length}):\n${failures.slice(0, 10).join('\n')}`
    ).toEqual([]);
  }
});

test('#4 Hatırla ön yüzünde terim adı kategoriyle aynıysa (Dizgi, Yazı Tasarımı) etiket gizlenir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');

  for (const id of ['dizgi', 'yazi-tasarimi']) {
    await seedDb(page, {
      currentDeckIds: allIds,
      deckIndex: allIds.indexOf(id),
      currentTermId: id,
      deckCompletedMessage: null,
      customDeckFilter: null,
      mode: 'study',
      roundEvaluatedIds: [],
      usedQuestionIds: [],
      activeQuiz: null,
      lastSessionDate: todayKey(),
      deckOrderDate: todayKey(),
      sessionInitialized: true,
      swipeHintSeen: true,
    });
    await page.reload();
    await page.waitForSelector('.term-card');
    await expect(page.locator('.card-front .category-tag')).toHaveCount(0);

    // Keşfet modunda görünmeye devam etmeli
    await page.getByRole('button', { name: 'Keşfet', exact: true }).first().click();
    await expect(page.locator('.card-front .category-tag')).toBeVisible();
  }
});

test('#5 en uzun üretilen soru 320x568 boyutunda yatay taşmadan ve kesilmemiş açıklamayla görünür', async ({
  page,
}) => {
  const longest = [...rawGenerated.concept].sort((a, b) => b.prompt.length - a.prompt.length)[0];
  expect(longest).toBeDefined();

  await page.setViewportSize({ width: 320, height: 568 });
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
      id: 'quiz-longest-320',
      items: [{ question: longest }],
      currentIndex: 0,
      completed: false,
      skipped: false,
      createdAt: Date.now(),
    },
    lastSessionDate: todayKey(),
    deckOrderDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });
  await page.reload();
  await page.waitForSelector('.quiz-card');

  const overflowBefore = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflowBefore).toBeLessThanOrEqual(1);
  await expect(page.locator('.quiz-prompt')).toBeVisible();

  await page.locator('.quiz-option').first().click();
  await page.waitForSelector('.quiz-feedback');
  const feedbackText = (await page.locator('.quiz-feedback').textContent()) ?? '';
  expect(feedbackText).not.toContain('____');
  expect(feedbackText).not.toContain('…');

  const overflowAfter = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth
  );
  expect(overflowAfter).toBeLessThanOrEqual(1);
});

test('#6 Enter ile değerlendirme yapıldığında odak animasyon sırasında ve sonrasında düğmede kalır', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');

  const knowBtn = page.locator('.action-circle.know');
  await knowBtn.focus();
  await expect(knowBtn).toBeFocused();

  await page.keyboard.press('Enter');
  await page.waitForTimeout(100);
  await expect(knowBtn).toHaveAttribute('aria-disabled', 'true');
  await expect(knowBtn).toBeFocused();

  await page.waitForTimeout(400);
  await expect(knowBtn).toBeFocused();
  expect(await knowBtn.getAttribute('aria-disabled')).toBeNull();

  // Yer imi düğmesi de kart çıkışında HTML disabled değil aria-disabled olmalı (odak korunur)
  const bookmarkBtn = page.locator('.bookmark-btn');
  await knowBtn.click();
  await page.waitForTimeout(100);
  await expect(bookmarkBtn).toHaveAttribute('aria-disabled', 'true');
  expect(await bookmarkBtn.getAttribute('disabled')).toBeNull();
});

test('#7 ekran boyutu değişince kaydırma işareti arka yüzde ve Hatırla ön yüzünde güncellenir', async ({
  page,
}) => {
  await page.goto('/');
  await page.waitForSelector('.term-card');

  // Arka yüz (eksen)
  await page.setViewportSize({ width: 420, height: 960 });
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
    deckOrderDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });
  await page.reload();
  await page.waitForSelector('.term-card');
  await page.locator('.action-circle.flip').click();
  await page.waitForTimeout(350);

  await expect(page.locator('.back-scroll-hint')).toBeHidden();
  await page.setViewportSize({ width: 320, height: 568 });
  await page.waitForTimeout(250);
  await expect(page.locator('.back-scroll-hint')).toBeVisible();
  await page.setViewportSize({ width: 420, height: 960 });
  await page.waitForTimeout(250);
  await expect(page.locator('.back-scroll-hint')).toBeHidden();

  // Hatırla ön yüz (tasinabilir-yazi) — kart yeniden kurulduğunda da gözlemci bağlı kalmalı
  await page.setViewportSize({ width: 390, height: 844 });
  await seedDb(page, {
    currentDeckIds: allIds,
    deckIndex: allIds.indexOf('tasinabilir-yazi'),
    currentTermId: 'tasinabilir-yazi',
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'study',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: null,
    lastSessionDate: todayKey(),
    deckOrderDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });
  await page.reload();
  await page.waitForSelector('.study-definition');
  await page.waitForTimeout(200);
  await expect(page.locator('.study-scroll-hint')).toBeHidden();

  // Dar ve kısa yüksekliğe (max-height: 500px üstü) küçültüldüğünde .study-definition taşar ve işaret çıkar
  await page.setViewportSize({ width: 280, height: 502 });
  await page.waitForTimeout(250);
  const overflows = await page.evaluate(() => {
    const sd = document.querySelector('.study-definition')!;
    return sd.scrollHeight - sd.clientHeight > 4;
  });
  expect(overflows).toBe(true);
  await expect(page.locator('.study-scroll-hint')).toBeVisible();

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(250);
  await expect(page.locator('.study-scroll-hint')).toBeHidden();
});

test('#8 ölçü düğmeleri (.metrics-toggle button) temel görünümde en az 11 px olur', async ({
  page,
}) => {
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedDb(page, {
    currentDeckIds: allIds,
    deckIndex: allIds.indexOf('taban-hatti-zemin'),
    currentTermId: 'taban-hatti-zemin',
    deckCompletedMessage: null,
    customDeckFilter: null,
    mode: 'explore',
    roundEvaluatedIds: [],
    usedQuestionIds: [],
    activeQuiz: null,
    lastSessionDate: todayKey(),
    deckOrderDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });

  for (const vp of [
    { width: 390, height: 844 },
    { width: 700, height: 960 },
  ]) {
    await page.setViewportSize(vp);
    await page.reload();
    await page.waitForSelector('.metrics-toggle button');
    const controls = page.locator('.metrics-toggle');
    await expect(controls.getByRole('button', { name: 'İkisi', pressed: true })).toHaveCount(1);
    await controls.getByRole('button', { name: 'Taban hattı' }).click();
    await expect(controls.getByRole('button', { name: 'Taban hattı', pressed: true })).toHaveCount(1);
    await expect(controls.getByRole('button', { pressed: true })).toHaveCount(1);
    const sizes = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.metrics-toggle button')).map((el) =>
        parseFloat(getComputedStyle(el).fontSize)
      )
    );
    expect(sizes.length).toBeGreaterThan(0);
    for (const fs of sizes) {
      expect(fs, `${vp.width}x${vp.height} metrics-toggle fontSize`).toBeGreaterThanOrEqual(11);
    }
  }
});

test('#9 IndexedDB işlemi abort olduğunda kayıt uyarı şeridi görünür', async ({ page }) => {
  await page.addInitScript(() => {
    const origTx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (
      storeNames: string | Iterable<string>,
      mode?: IDBTransactionMode,
      options?: IDBTransactionOptions
    ) {
      const tx = origTx.call(this, storeNames, mode, options);
      if (mode === 'readwrite') {
        const origPut = IDBObjectStore.prototype.put;
        const origObjStore = tx.objectStore.bind(tx);
        tx.objectStore = (name: string) => {
          const store = origObjStore(name);
          store.put = function (...args: Parameters<typeof origPut>) {
            const req = origPut.apply(this, args);
            setTimeout(() => {
              try {
                tx.abort();
              } catch {
                // zaten sonlandıysa geç
              }
            }, 0);
            return req;
          };
          return store;
        };
      }
      return tx;
    };
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await page.locator('.bookmark-btn').click();
  await expect(page.locator('.storage-warning-banner[role="alert"]')).toBeVisible();
});
