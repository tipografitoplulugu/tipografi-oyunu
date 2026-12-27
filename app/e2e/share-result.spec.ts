import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import sharp from 'sharp';
import type { TermDataset } from '../src/types';
import { createEmptyProgress } from '../src/utils/srs';

const { terms } = JSON.parse(readFileSync('src/data/terms.json', 'utf8')) as TermDataset;
const ids = terms.map((term) => term.id);
const viewports = [
  { width: 320, height: 568 },
  { width: 375, height: 667 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
];

async function lastCard(page: Page, withQuiz = false) {
  await page.clock.install({ time: new Date(2026, 11, 23, 12) });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();
  const progress = ids.slice(0, -1).map((id) => ({
    ...createEmptyProgress(id), seen: true, discoveryXpAwarded: true, selfStatus: 'know',
  }));
  await page.evaluate(async ({ ids, progress, withQuiz }) => {
    const request = indexedDB.open('tipografi-sozlugu-db');
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    const tx = db.transaction(['meta', 'progress'], 'readwrite');
    for (const p of progress) tx.objectStore('progress').put(p);
    tx.objectStore('meta').put({
      currentDeckIds: ids, deckIndex: ids.length - 1, currentTermId: ids.at(-1),
      roundEvaluatedIds: withQuiz ? ids.slice(0, 4) : [], usedQuestionIds: [],
      activeQuiz: null, lastSessionDate: '2026-12-23', sessionInitialized: true,
      swipeHintSeen: true, mode: 'explore', customDeckFilter: null,
    }, 'session');
    tx.objectStore('meta').put({
      xp: 950, dailyEvaluatedByDate: { '2026-12-23': ids.slice(-5, -1) },
      quizAnsweredCount: 38, quizCorrectCount: 32,
    }, 'stats');
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, { ids, progress, withQuiz });
  await page.reload();
  await expect(page.locator('.deck-position')).toHaveText('96 / 96');
  await page.keyboard.press('ArrowRight');
  await page.clock.fastForward(500);
}

// page.clock oyun animasyonunu ilerletir, IndexedDB işlemlerini ilerletmez.
async function savedSession(page: Page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('tipografi-sozlugu-db');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const session = db.transaction('meta').objectStore('meta').get('session');
      session.onsuccess = () => resolve(session.result);
      session.onerror = () => reject(session.error);
      db.close();
    };
  }));
}

test('son keşifte çetele açılır, tekrar ve yenilemede yeniden açılmaz', async ({ page }) => {
  await lastCard(page);
  const dialog = page.getByRole('dialog', { name: 'Tebrikler!' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('ArrowLeft');
  await page.clock.fastForward(500);
  await dialog.getByRole('button', { name: 'Desteye dön' }).click();
  expect(await page.locator('.toast').textContent()).toBe('');
  await expect(page.locator('.deck-position')).toHaveText('01 / 96');
  await page.getByRole('button', { name: 'Geri al' }).click();
  await page.keyboard.press('ArrowRight');
  await page.clock.fastForward(500);
  await expect(dialog).toBeHidden();
  await expect.poll(() => savedSession(page)).toMatchObject({ deckIndex: 0, discoveryCelebration: 'seen' });
  await page.reload();
  await expect(page.locator('.deck-position')).toHaveText('01 / 96');
  await expect(dialog).toBeHidden();
});

test('son kart mini testi kesmez, yenilemeden sonra testi kapatınca çeteleyi açar', async ({ page }) => {
  await lastCard(page, true);
  const skip = page.locator('.quiz-skip-btn');
  await expect(skip).toBeVisible();
  await expect.poll(() => savedSession(page)).toMatchObject({
    discoveryCelebration: 'pending', activeQuiz: { currentIndex: 0 },
  });
  await page.reload();
  await expect(skip).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  for (let i = 0; i < 2; i++) {
    await page.locator('.quiz-option, .visual-option-card').first().click();
    await page.getByRole('button', { name: 'Devam' }).click();
  }
  const correct = Number((await page.locator('.quiz-summary-score').innerText()).split('/')[0]);
  await page.getByRole('button', { name: 'Desteye dön' }).click();
  const dialog = page.getByRole('dialog', { name: 'Tebrikler!' });
  await expect(dialog.getByRole('img')).toHaveAttribute('alt', new RegExp('40 soruda ' + (32 + correct) + ' doğru'));
});

test('çetele paylaşımı dört ekran boyutunda kullanılabilir', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Çetele', exact: true }).click();
  const trigger = page.getByRole('button', { name: 'Çetelemi paylaş' });
  for (const viewport of viewports) {
    await page.setViewportSize(viewport);
    await expect(trigger).toBeInViewport();
    await trigger.click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.getByRole('img')).toBeVisible();
    await expect(dialog.getByRole('img')).not.toHaveAttribute('alt', /%/);
    await expect(dialog.getByRole('button', { name: 'Görseli kaydet' })).toBeEnabled();
    await expect(dialog.getByRole('button', { name: 'Bağlantıyı kopyala' })).toBeInViewport({ ratio: 1 });
    expect(await dialog.evaluate((d) => d.scrollWidth <= d.clientWidth)).toBe(true);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
});

test('kart, metin ve bağlantı kullanıcı isteğiyle paylaşılır ve PNG olarak kaydedilir', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => true });
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => {
      const file = data.files?.[0];
      document.body.dataset.shared = JSON.stringify({
        text: data.text, url: data.url, type: file?.type, size: file?.size,
      });
    } });
    Object.defineProperty(navigator, 'clipboard', { value: {
      writeText: async (text: string) => { document.body.dataset.copied = text; },
    } });
  });
  await lastCard(page);
  const dialog = page.getByRole('dialog');
  const preview = dialog.getByRole('img');
  await expect(preview).toHaveAttribute('alt', /96\/96 terimi keşfettim\.\s+%84 test doğruluğu · 38 soruda 32 doğru/);
  expect(await page.evaluate(() => document.body.dataset.shared)).toBeUndefined();
  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Görseli kaydet' }).click();
  const png = await download;
  expect(png.suggestedFilename()).toBe('tipografi-oyunu-cetelem.png');
  const data = readFileSync(await png.path());
  expect(await sharp(data).metadata()).toMatchObject({ format: 'png', width: 1080, height: 1920 });
  const url = 'https://tipografitoplulugu.github.io/tipografi-oyunu/';
  const text = await preview.getAttribute('alt');
  await dialog.getByRole('button', { name: 'Paylaş', exact: true }).click();
  expect(await page.evaluate(() => JSON.parse(document.body.dataset.shared!))).toEqual({
    text, url, type: 'image/png', size: data.byteLength,
  });
  await dialog.getByRole('button', { name: 'Bağlantıyı kopyala' }).click();
  await expect(dialog.getByRole('status')).toHaveText('Oyun bağlantısı kopyalandı.');
  expect(await page.evaluate(() => document.body.dataset.copied)).toBe(url);
});

test('dosya desteklenmezse metin sunar, paylaşımın iptali hata göstermez', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'canShare', { value: () => false });
    Object.defineProperty(navigator, 'share', { value: async (data: ShareData) => {
      document.body.dataset.shared = JSON.stringify(data);
      throw new DOMException('', 'AbortError');
    } });
  });
  await page.goto('/');
  await page.getByRole('button', { name: 'Çetele', exact: true }).click();
  await page.getByRole('button', { name: 'Çetelemi paylaş' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Paylaş', exact: true }).click();
  const sent = await page.evaluate(() => JSON.parse(document.body.dataset.shared!));
  expect(sent.files).toBeUndefined();
  expect(sent.text).toContain('0/96');
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText('açılamadı');
});

test('çevrimdışıyken ve pano yokken elle kopyalama için yalnızca bağlantıyı sunar', async ({ page, context }) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: undefined });
  });
  await page.goto('/');
  await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
    { timeout: 15_000 }).toBe(true);
  await context.setOffline(true);
  await page.reload();
  await page.getByRole('button', { name: 'Çetele', exact: true }).click();
  await page.getByRole('button', { name: 'Çetelemi paylaş' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('button', { name: 'Paylaş', exact: true })).toBeHidden();
  await expect(dialog.getByRole('img')).toBeVisible();
  await dialog.getByRole('button', { name: 'Bağlantıyı kopyala' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Oyun bağlantısı' }))
    .toHaveValue('https://tipografitoplulugu.github.io/tipografi-oyunu/');
});
