import { execFileSync } from 'node:child_process';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { preview } from 'vite';

const base = '/tipografi-oyunu/';

function buildRelease(outDir: string, tag: string) {
  execFileSync(process.execPath, ['node_modules/vite/bin/vite.js', 'build', '--outDir', outDir], {
    env: { ...process.env, VITE_BASE_PATH: base, VITE_BUILD_TAG: tag },
  });
}

async function readProgress(page: Page) {
  return page.evaluate(() => new Promise((resolve, reject) => {
    const open = indexedDB.open('tipografi-sozlugu-db');
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction(['progress', 'meta']);
      const progress = tx.objectStore('progress').getAll();
      const stats = tx.objectStore('meta').get('stats');
      const session = tx.objectStore('meta').get('session');
      tx.onabort = () => reject(tx.error);
      tx.oncomplete = () => resolve({
        saved: progress.result.filter((item) => item.saved).map((item) => item.termId),
        xp: stats.result?.xp,
        answered: stats.result?.quizAnsweredCount,
        quiz: session.result?.activeQuiz,
      });
      db.close();
    };
  }));
}

test('Güncelle ile sürüm değiştiğinde yarım test ve ilerleme çevrimdışı da korunur', async ({
  page, context, hasTouch,
}, testInfo) => {
  test.setTimeout(90_000);
  const press = (button: Locator) => hasTouch ? button.tap() : button.click();
  // Her proje aynı kökende iki gerçek paket sunar. Normal dist çıktısına dokunulmaz.
  const outDir = testInfo.outputPath('release');
  buildRelease(outDir, 'surum-a');
  const server = await preview({
    configFile: false,
    base,
    build: { outDir },
    preview: { host: '127.0.0.1', port: 0, headers: { 'Cache-Control': 'no-store' } },
  });
  try {
    const address = server.httpServer.address();
    if (!address || typeof address === 'string') throw new Error('Önizleme adresi alınamadı');
    const url = `http://127.0.0.1:${address.port}${base}`;
    await page.goto(url);
    await expect(page.locator('html')).toHaveAttribute('data-app-build', 'surum-a');
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller)),
      { timeout: 15_000 }).toBe(true);

    // Güncellemeyi açık testin dışındaki sekmeden onaylayacağız.
    const other = await context.newPage();
    await other.goto(url);
    await expect(other.locator('.term-card')).toBeVisible();
    await page.bringToFront();
    await press(page.locator('.bookmark-btn'));
    await expect(page.locator('.bookmark-btn')).toHaveAttribute('aria-pressed', 'true');
    for (let i = 1; i <= 5; i++) {
      await expect(page.locator('.deck-position')).toHaveText(`0${i} / 96`);
      await press(page.getByRole('button', { name: 'Biliyorum', exact: true }));
    }
    await press(page.locator('.quiz-option').first());
    await expect(page.locator('.quiz-feedback')).toBeVisible();
    const prompt = await page.locator('.quiz-prompt').textContent() ?? '';
    const feedback = await page.locator('.quiz-feedback').textContent() ?? '';
    await expect.poll(() => readProgress(page)).toMatchObject({
      xp: 50, answered: 1, saved: [expect.any(String)], quiz: { currentIndex: 0 },
    });
    const before = await readProgress(page);

    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-app-build', 'surum-a');
    await expect(page.locator('.quiz-feedback')).toHaveText(feedback);
    expect(await readProgress(page)).toEqual(before);
    buildRelease(outDir, 'surum-b');
    await context.setOffline(false);
    await other.bringToFront();
    await other.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      await registration.update();
    });
    const update = other.getByRole('button', { name: 'Güncelle', exact: true });
    await expect(update).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.sw-banner')).toHaveCount(0);
    await press(update);
    await expect(other.locator('html')).toHaveAttribute('data-app-build', 'surum-b', { timeout: 15_000 });
    await expect(other.locator('.quiz-prompt')).toHaveText(prompt);
    await expect(other.locator('.quiz-feedback')).toHaveText(feedback);
    expect(await readProgress(other)).toEqual(before);

    // Güncelle'ye basılmayan sekme oyunun ortasında yeniden yüklenmemeli.
    await expect(page.locator('html')).toHaveAttribute('data-app-build', 'surum-a');
    await page.close();
    await other.close();
    await context.setOffline(true);
    const reopened = await context.newPage();
    await reopened.goto(url);
    await expect(reopened.locator('html')).toHaveAttribute('data-app-build', 'surum-b');
    await expect(reopened.locator('.quiz-prompt')).toHaveText(prompt);
    await expect(reopened.locator('.quiz-feedback')).toHaveText(feedback);
    expect(await readProgress(reopened)).toEqual(before);
    await press(reopened.getByRole('button', { name: 'Devam', exact: true }));
    await expect(reopened.locator('.quiz-card')).toHaveAttribute('aria-label', /2\/2/);
  } finally {
    await context.setOffline(false);
    await server.close();
  }
});
