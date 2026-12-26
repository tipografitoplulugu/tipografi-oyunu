import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { TermDataset } from '../src/types';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rawTerms = JSON.parse(readFileSync(resolve(__dirname, '../src/data/terms.json'), 'utf8')) as TermDataset;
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

interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

function rectsOverlap(a: RectLike, b: RectLike): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

async function readCardSnapshot(page: Page) {
  return page.evaluate(() => {
    const card = document.querySelector('.term-card') as HTMLElement | null;
    const leftStamp = document.querySelector('.swipe-stamp.stamp-left') as HTMLElement | null;
    const rightStamp = document.querySelector('.swipe-stamp.stamp-right') as HTMLElement | null;
    const mainEl = document.querySelector('main') as HTMLElement | null;
    const matrix = card ? new DOMMatrix(getComputedStyle(card).transform) : null;
    let mainScrollable = false;
    if (mainEl) {
      const ovx = getComputedStyle(mainEl).overflowX;
      const prev = mainEl.scrollLeft;
      mainEl.scrollLeft = 50;
      mainScrollable = ovx !== 'clip' && ovx !== 'hidden' && mainEl.scrollLeft !== prev;
      mainEl.scrollLeft = prev;
    }
    return {
      demoAttr: card?.getAttribute('data-swipe-demo') ?? null,
      m41: matrix ? matrix.m41 : 0,
      leftOpacity: leftStamp ? Number(getComputedStyle(leftStamp).opacity) : 0,
      rightOpacity: rightStamp ? Number(getComputedStyle(rightStamp).opacity) : 0,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      mainOverflow: mainScrollable,
    };
  });
}

async function readPersistedProgressAndStats(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('tipografi-sozlugu-db', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const result = await new Promise<{
      xp: number;
      dailyCount: number;
      progressCount: number;
      swipeHintSeen: boolean | undefined;
    }>((resolve, reject) => {
      const tx = db.transaction(['meta', 'progress'], 'readonly');
      const statsReq = tx.objectStore('meta').get('stats');
      const sessionReq = tx.objectStore('meta').get('session');
      const progReq = tx.objectStore('progress').getAll();
      tx.oncomplete = () => {
        const stats = statsReq.result as { xp?: number; dailyEvaluatedByDate?: Record<string, string[]> } | undefined;
        const session = sessionReq.result as { swipeHintSeen?: boolean } | undefined;
        const daily = stats?.dailyEvaluatedByDate
          ? Object.values(stats.dailyEvaluatedByDate).reduce((acc, arr) => acc + arr.length, 0)
          : 0;
        resolve({
          xp: stats?.xp ?? 0,
          dailyCount: daily,
          progressCount: Array.isArray(progReq.result) ? progReq.result.length : 0,
          swipeHintSeen: session?.swipeHintSeen,
        });
      };
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return result;
  });
}

async function waitForDemoMoveRight(page: Page) {
  await expect
    .poll(
      async () => {
        const snap = await readCardSnapshot(page);
        return snap.demoAttr === 'playing' && snap.m41 > 20;
      },
      { timeout: 2200, intervals: [40] }
    )
    .toBe(true);
}

async function seedLegacyDb(
  page: Page,
  session: Record<string, unknown> | null,
  progressItems: Array<Record<string, unknown>>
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
        if (s) {
          tx.objectStore('meta').put(s, 'session');
        } else {
          tx.objectStore('meta').delete('session');
        }
        tx.objectStore('progress').clear();
        for (const item of items) tx.objectStore('progress').put(item);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { s: session, items: progressItems }
  );
}

for (const vp of [
  { name: '320x568', width: 320, height: 568 },
  { name: '390x844', width: 390, height: 844 },
]) {
  test(`Test A (${vp.name}): ilk açılış gösterimi, damgalar, taşmasızlık ve sıfır yan etki`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');
    await expect(page.locator('.term-card')).toBeVisible();

    // Görünen ipucu şeridi yok, ekran okuyucu metni var; normal modda damgalarda ok yok
    await expect(page.locator('.swipe-hint-bar')).toHaveCount(0);
    await expect(page.locator('.sr-only.swipe-hint-sr[role="note"]')).toHaveText(
      'Sola kaydır: Tekrar et · Sağa kaydır: Biliyorum · Dokun: Çevir'
    );
    await expect(page.locator('.swipe-stamp.stamp-left')).toHaveText('TEKRAR ET');
    await expect(page.locator('.swipe-stamp.stamp-right')).toHaveText('BİLİYORUM');

    // 800 ms öncesinde kart hareketsiz olmalı
    await page.waitForTimeout(350);
    const earlySnap = await readCardSnapshot(page);
    expect(Math.abs(earlySnap.m41), '800 ms öncesinde kart kaymamalı').toBeLessThan(2);
    expect(earlySnap.demoAttr).not.toBe('playing');

    // Gösterimin başlamasını ve 2,6 sn boyunca sağ-sol hareketini örnekle
    await expect
      .poll(async () => (await readCardSnapshot(page)).demoAttr, {
        timeout: 1200,
        intervals: [30],
      })
      .toBe('playing');

    const startedAt = Date.now();
    let maxX = 0;
    let minX = 0;
    let maxRightOpacity = 0;
    let maxLeftOpacity = 0;
    let sawDocOverflow = false;
    let sawMainOverflow = false;
    let endedAt: number | null = null;

    while (Date.now() - startedAt < 2600) {
      const snap = await readCardSnapshot(page);
      maxX = Math.max(maxX, snap.m41);
      minX = Math.min(minX, snap.m41);
      maxRightOpacity = Math.max(maxRightOpacity, snap.rightOpacity);
      maxLeftOpacity = Math.max(maxLeftOpacity, snap.leftOpacity);
      if (snap.docOverflow) sawDocOverflow = true;
      if (snap.mainOverflow) sawMainOverflow = true;
      if (snap.demoAttr !== 'playing' && endedAt === null) {
        endedAt = Date.now() - startedAt;
      }
      await page.waitForTimeout(50);
    }

    expect(maxX, 'sağa kayma ~70 px olmalı').toBeGreaterThanOrEqual(45);
    expect(maxX, 'sağa kayma 85 px üstüne çıkmamalı').toBeLessThanOrEqual(85);
    expect(maxRightOpacity, 'BİLİYORUM damgası görünmeli').toBeGreaterThanOrEqual(0.5);
    expect(minX, 'sola kayma ~-70 px olmalı').toBeLessThanOrEqual(-45);
    expect(minX, 'sola kayma -85 px altına inmemeli').toBeGreaterThanOrEqual(-85);
    expect(maxLeftOpacity, 'TEKRAR ET damgası görünmeli').toBeGreaterThanOrEqual(0.5);
    expect(sawDocOverflow, 'sayfada yatay kaydırma çubuğu oluşmamalı').toBe(false);
    expect(sawMainOverflow, 'main alanında yatay taşma oluşmamalı').toBe(false);
    expect(endedAt, 'gösterim 2,5 sn içinde bitmeli').not.toBeNull();
    expect(endedAt!, 'gösterim 2,5 sn süresini geçmemeli').toBeLessThanOrEqual(2500);

    const afterSnap = await readCardSnapshot(page);
    expect(afterSnap.demoAttr).not.toBe('playing');
    expect(Math.abs(afterSnap.m41)).toBeLessThan(1);
    expect(afterSnap.leftOpacity).toBe(0);
    expect(afterSnap.rightOpacity).toBe(0);

    // Sıfır yan etki: konum 01/96, IndexedDB'de XP/değerlendirme/tekrar yok
    await expect(page.locator('.deck-position')).toHaveText('01 / 96');
    const persisted = await readPersistedProgressAndStats(page);
    expect(persisted.xp).toBe(0);
    expect(persisted.dailyCount).toBe(0);
    expect(persisted.progressCount).toBe(0);

    // Çetele ekranında 0 / 96 ve 0 / 5
    await page.getByRole('navigation', { name: 'Ana gezinme' }).getByRole('button', { name: 'Çetele' }).click();
    await expect(page.locator('.stat-card').nth(0)).toContainText('0 / 96');
    await expect(page.locator('.daily-goal-card')).toContainText('0 / 5');
  });
}

test('Test B: kullanıcı bir şey yapmazsa 5 sn sonra bir kez daha oynar, sonra durur', async ({
  page,
}) => {
  test.setTimeout(25000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();

  // 1. oynatma başlar ve waiting durumuna geçer
  await expect
    .poll(async () => (await readCardSnapshot(page)).demoAttr, {
      timeout: 1800,
      intervals: [40],
    })
    .toBe('playing');

  await expect
    .poll(async () => (await readCardSnapshot(page)).demoAttr, {
      timeout: 3200,
      intervals: [50],
    })
    .toBe('waiting');

  const waitingStart = Date.now();
  await expect
    .poll(async () => (await readCardSnapshot(page)).demoAttr, {
      timeout: 6500,
      intervals: [80],
    })
    .toBe('playing');
  const waitedMs = Date.now() - waitingStart;
  expect(waitedMs, '2. oynatma ~5 sn sonra başlamalı').toBeGreaterThanOrEqual(4300);

  // 2. oynatmada kart gerçekten tekrar hareket etmeli
  let secondMaxAbsX = 0;
  await expect
    .poll(
      async () => {
        const snap = await readCardSnapshot(page);
        secondMaxAbsX = Math.max(secondMaxAbsX, Math.abs(snap.m41));
        return snap.demoAttr;
      },
      { timeout: 3200, intervals: [50] }
    )
    .toBe('done');
  expect(secondMaxAbsX).toBeGreaterThanOrEqual(40);

  // 1,5 sn daha bekle: bir daha başlamamalı, ilerleme/çentik değişmemeli
  await page.waitForTimeout(1500);
  const finalSnap = await readCardSnapshot(page);
  expect(finalSnap.demoAttr).toBe('done');
  expect(Math.abs(finalSnap.m41)).toBeLessThan(1);
  const persisted = await readPersistedProgressAndStats(page);
  expect(persisted.xp).toBe(0);
  expect(persisted.progressCount).toBe(0);
});

test('Test C1: oynarken dokunma anında keser, kartı çevirir ve ikinci açılışta gösterim çıkmaz', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();

  await waitForDemoMoveRight(page);
  const box = await page.locator('.term-card').boundingBox();
  expect(box).not.toBeNull();
  await page.mouse.click(box!.x + box!.width * 0.5, box!.y + box!.height * 0.5);

  await expect(page.locator('.term-card')).toHaveClass(/flipped/);
  const snap = await readCardSnapshot(page);
  expect(snap.demoAttr).toBe('off');

  // IndexedDB session kaydının tamamlanmasını bekle
  await expect
    .poll(async () => (await readPersistedProgressAndStats(page)).swipeHintSeen, {
      timeout: 2000,
      intervals: [40],
    })
    .toBe(true);

  // Yenilemede swipeHintSeen true olduğu için gösterim çıkmamalı
  await page.reload();
  await expect(page.locator('.term-card')).toBeVisible();
  await page.waitForTimeout(1400);
  const reloadSnap = await readCardSnapshot(page);
  expect(reloadSnap.demoAttr).toBe('off');
  expect(Math.abs(reloadSnap.m41)).toBeLessThan(1);
});

test('Test C2: oynarken ArrowRight anında keser, değerlendirir ve yenilemede çıkmaz', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();

  await waitForDemoMoveRight(page);
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(450);

  await expect(page.locator('.deck-position')).toHaveText('02 / 96');
  await page.reload();
  await expect(page.locator('.term-card')).toBeVisible();
  await page.waitForTimeout(1400);
  const reloadSnap = await readCardSnapshot(page);
  expect(reloadSnap.demoAttr).toBe('off');
  expect(Math.abs(reloadSnap.m41)).toBeLessThan(1);
});

test('Test C3: oynarken Biliyorum düğmesi anında keser ve kartı değerlendirir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();

  await waitForDemoMoveRight(page);
  await page.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page.waitForTimeout(450);

  await expect(page.locator('.deck-position')).toHaveText('02 / 96');
});

test('Test C4: oynarken sağa sürükleme anında keser ve kartı değerlendirir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();

  await waitForDemoMoveRight(page);
  const box = await page.locator('.term-card').boundingBox();
  expect(box).not.toBeNull();
  const sx = box!.x + box!.width * 0.5;
  const sy = box!.y + box!.height * 0.5;
  await page.mouse.move(sx, sy);
  await page.mouse.down();
  await page.mouse.move(sx + 150, sy, { steps: 6 });
  await page.mouse.up();
  await page.waitForTimeout(450);

  await expect(page.locator('.deck-position')).toHaveText('02 / 96');
});

test('Test C5: Hatırla moduna geçince ve eski kullanıcı kaydında gösterim çalışmaz', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();

  // 800 ms dolmadan Hatırla moduna geç
  await page.getByRole('button', { name: 'Hatırla', exact: true }).click();
  await page.waitForTimeout(1400);
  const studySnap = await readCardSnapshot(page);
  expect(studySnap.demoAttr).toBe('off');
  expect(Math.abs(studySnap.m41)).toBeLessThan(1);

  // Eski kullanıcı: swipeHintSeen tanımsız ama ilerleme kaydı var
  await seedLegacyDb(
    page,
    {
      currentDeckIds: allIds,
      deckIndex: 0,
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
        termId: allIds[0],
        saved: false,
        selfStatus: 'know',
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 1,
        updatedAt: Date.now(),
      },
    ]
  );
  await page.reload();
  await expect(page.locator('.term-card')).toBeVisible();
  await page.waitForTimeout(1400);
  const legacySnap = await readCardSnapshot(page);
  expect(legacySnap.demoAttr).toBe('off');
  expect(Math.abs(legacySnap.m41)).toBeLessThan(1);
});

for (const vp of [
  { name: '320x568', width: 320, height: 568 },
  { name: '390x844', width: 390, height: 844 },
  { name: '844x390', width: 844, height: 390 },
]) {
  test(`Test D (${vp.name}): prefers-reduced-motion açıkken kart oynamaz, iki damga çakışmadan sabit görünür`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');
    await expect(page.locator('.term-card')).toBeVisible();
    await page.waitForTimeout(1100);

    const layout = await page.evaluate(() => {
      const card = document.querySelector('.term-card') as HTMLElement;
      const left = document.querySelector('.swipe-stamp.stamp-left') as HTMLElement;
      const right = document.querySelector('.swipe-stamp.stamp-right') as HTMLElement;
      const title = document.querySelector('.term-title') as HTMLElement;
      const bookmark = document.querySelector('.bookmark-btn') as HTMLElement;
      const category = document.querySelector('.card-front .category-tag') as HTMLElement;
      const matrix = new DOMMatrix(getComputedStyle(card).transform);
      const cr = card.getBoundingClientRect();
      const lr = left.getBoundingClientRect();
      const rr = right.getBoundingClientRect();
      const tr = title.getBoundingClientRect();
      const br = bookmark.getBoundingClientRect();
      const catr = category.getBoundingClientRect();
      return {
        demoAttr: card.getAttribute('data-swipe-demo'),
        m41: matrix.m41,
        leftText: left.textContent?.trim() ?? '',
        rightText: right.textContent?.trim() ?? '',
        leftOpacity: Number(getComputedStyle(left).opacity),
        rightOpacity: Number(getComputedStyle(right).opacity),
        docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
        cardRect: { left: cr.left, top: cr.top, right: cr.right, bottom: cr.bottom },
        leftRect: { left: lr.left, top: lr.top, right: lr.right, bottom: lr.bottom },
        rightRect: { left: rr.left, top: rr.top, right: rr.right, bottom: rr.bottom },
        titleRect: { left: tr.left, top: tr.top, right: tr.right, bottom: tr.bottom },
        bookmarkRect: { left: br.left, top: br.top, right: br.right, bottom: br.bottom },
        categoryRect: { left: catr.left, top: catr.top, right: catr.right, bottom: catr.bottom },
      };
    });

    expect(layout.demoAttr).toBe('static');
    expect(layout.leftText).toBe('← TEKRAR ET');
    expect(layout.rightText).toBe('BİLİYORUM →');
    expect(Math.abs(layout.m41), 'reduced-motion açıkken kart oynamamalı').toBeLessThan(0.5);
    expect(layout.leftOpacity).toBeGreaterThanOrEqual(0.8);
    expect(layout.rightOpacity).toBeGreaterThanOrEqual(0.8);
    expect(layout.docOverflow).toBe(false);
    expect(rectsOverlap(layout.leftRect, layout.rightRect), 'iki damga çakışmamalı').toBe(false);
    expect(rectsOverlap(layout.leftRect, layout.titleRect), 'sol damga terim adına binmemeli').toBe(false);
    expect(rectsOverlap(layout.rightRect, layout.titleRect), 'sağ damga terim adına binmemeli').toBe(false);
    expect(rectsOverlap(layout.leftRect, layout.bookmarkRect), 'sol damga kaydet düğmesine değmemeli').toBe(false);
    expect(rectsOverlap(layout.rightRect, layout.bookmarkRect), 'sağ damga kaydet düğmesine değmemeli').toBe(false);
    expect(rectsOverlap(layout.leftRect, layout.categoryRect), 'sol damga kategori etiketine değmemeli').toBe(false);
    expect(rectsOverlap(layout.rightRect, layout.categoryRect), 'sağ damga kategori etiketine değmemeli').toBe(false);
    expect(layout.leftRect.left).toBeGreaterThanOrEqual(layout.cardRect.left - 1);
    expect(layout.rightRect.right).toBeLessThanOrEqual(layout.cardRect.right + 1);
    expect(layout.leftRect.top).toBeGreaterThanOrEqual(layout.cardRect.top - 1);
    expect(layout.rightRect.top).toBeGreaterThanOrEqual(layout.cardRect.top - 1);

    // axe-core ihlal bildirmemeli
    const axe = await new AxeBuilder({ page }).analyze();
    expect(axe.violations, `reduced-motion axe (${vp.name})`).toEqual([]);

    // İlk etkileşimde iki damga anında kaybolur, oksuz metne döner ve kart çevrilir
    await page.keyboard.press(' ');
    await expect(page.locator('.term-card')).toHaveClass(/flipped/);
    await expect
      .poll(async () => {
        const snap = await readCardSnapshot(page);
        return { demoAttr: snap.demoAttr, left: snap.leftOpacity, right: snap.rightOpacity };
      }, { timeout: 1000, intervals: [20] })
      .toEqual({ demoAttr: 'off', left: 0, right: 0 });
    await expect(page.locator('.swipe-stamp.stamp-left')).toHaveText('TEKRAR ET');
    await expect(page.locator('.swipe-stamp.stamp-right')).toHaveText('BİLİYORUM');
  });
}
