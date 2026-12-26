import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

test('önbellek listesi ve bütünlük değerleri son üretim dosyalarıyla eşleşir', () => {
  const sw = readFileSync('dist/sw.js', 'utf8');
  const urls = JSON.parse(sw.match(/const PRECACHE_URLS = (\[[^;]+\]);/)![1]) as string[];
  const integrity = JSON.parse(sw.match(/const PRECACHE_INTEGRITY = (\{[^;]+\});/)?.[1] ?? '{}');
  expect(urls).toContain('index.html');
  expect(urls.some((url) => url.endsWith('.js'))).toBe(true);
  for (const url of urls) {
    const bytes = readFileSync(resolve('dist', url));
    expect(integrity[url], url).toBe('sha256-' + createHash('sha256').update(bytes).digest('base64'));
  }
});

test('kart işlemi iptal edilirse yenilemede oturum ilerlemenin önüne geçmez', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();
  await page.evaluate(() => {
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof original>) {
      const tx = original.apply(this, args);
      if (tx.mode === 'readwrite' && tx.objectStoreNames.contains('progress')) {
        queueMicrotask(() => tx.abort());
      }
      return tx;
    };
  });
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.deck-position')).toHaveText('02 / 96');
  await expect(page.locator('.storage-warning-banner')).toBeVisible();
  await page.reload();
  await expect(page.locator('.deck-position')).toHaveText('01 / 96');
  await page.getByRole('button', { name: 'Çetele' }).click();
  await expect(page.locator('.daily-goal-top strong')).toHaveText('0 / 5');
});

test('ilk okuma iptal olursa boş oturum kayıtlı konumun üzerine yazılmaz', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('.deck-position')).toHaveText('02 / 96');
  await page.addInitScript(() => {
    if (sessionStorage.getItem('aborted')) return;
    const original = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...args: Parameters<typeof original>) {
      const tx = original.apply(this, args);
      if (tx.mode === 'readonly') {
        sessionStorage.setItem('aborted', '1');
        queueMicrotask(() => tx.abort());
      }
      return tx;
    };
  });
  await page.reload();
  await expect(page.locator('.storage-warning-banner')).toBeVisible();
  await expect(page.locator('.deck-position')).toHaveText('01 / 96');
  await page.reload();
  await expect(page.locator('.deck-position')).toHaveText('02 / 96');
});

test('#18 sw.js precache listesinde .woff bulunmaz, .woff2 bulunur ve çevrimdışı açılır', async ({
  page,
  context,
}) => {
  await page.goto('/');
  await page.waitForSelector('.term-card');

  const swText = await page.evaluate(async () => {
    const res = await fetch('/sw.js');
    return res.text();
  });
  expect(swText).not.toMatch(/\.woff"/);
  expect(swText).toMatch(/\.woff2"/);

  // SW'nin kontrolü devralmasını bekle ve çevrimdışı açılışı doğrula
  const swReady = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return false;
    await navigator.serviceWorker.ready;
    if (navigator.serviceWorker.controller) return true;
    return await new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => resolve(Boolean(navigator.serviceWorker.controller)), 4000);
      navigator.serviceWorker.addEventListener(
        'controllerchange',
        () => {
          clearTimeout(timer);
          resolve(true);
        },
        { once: true }
      );
    });
  });
  expect(swReady).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('.term-card')).toBeVisible();
  await context.setOffline(false);
});

test('#20 iki sekmede eşzamanlı değerlendirmelerde çentik, IndexedDB xp ve günlük sayaç geri gitmez', async ({
  context,
}) => {
  const page1 = await context.newPage();
  const page2 = await context.newPage();

  await page1.goto('/');
  await page2.goto('/');
  await expect(page1.locator('.term-card')).toBeVisible();
  await expect(page2.locator('.term-card')).toBeVisible();

  // Sekme 1: ilk kartı (Uyumlama) "Biliyorum" -> 1 çentik (IndexedDB xp = 10)
  await page1.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page1.waitForTimeout(450);

  // Sekme 2 (yenilemeden): farklı bir kartı işaretle -> 2 çentik (IndexedDB xp = 20)
  await page2.getByRole('button', { name: 'Rastgele', exact: true }).click();
  await page2.waitForTimeout(200);
  await page2.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page2.waitForTimeout(550);

  // Her iki sekmede Çetele -> 2 / 96, günlük 2 / 5 ve IndexedDB stats.xp = 20 olmalı
  for (const p of [page1, page2]) {
    await p.locator('nav.bottom-nav button').nth(2).click();
    await p.waitForSelector('.daily-goal-card');
    await p.waitForTimeout(350);
    await expect(p.locator('.daily-goal-top strong')).toHaveText('2 / 5');
    await expect(p.locator('.stat-card').nth(0).locator('strong')).toHaveText('2 / 96');
    await expect(p.locator('.stat-card').nth(0).locator('span')).toHaveText(
      'Çentik: Keşfettiğin terim'
    );
    const storedXp = await p.evaluate(async () => {
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const req = indexedDB.open('tipografi-sozlugu-db', 1);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
      });
      const stats = await new Promise<{ xp?: number } | undefined>((resolve, reject) => {
        const tx = db.transaction(['meta'], 'readonly');
        const req = tx.objectStore('meta').get('stats');
        req.onsuccess = () => resolve(req.result as { xp?: number } | undefined);
        req.onerror = () => reject(req.error);
      });
      db.close();
      return stats?.xp;
    });
    expect(storedXp).toBe(20);
  }

  await page1.close();
  await page2.close();
});

test('arayüzde XP metni kalmamıştır ve çentik kutusu iki sütuna yayılır', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();

  // Keşfet ön yüz
  expect((await page.locator('body').innerText())).not.toMatch(/\bXP\b/);

  // Keşfet arka yüz
  await page.locator('.action-circle.flip').click();
  await page.waitForTimeout(250);
  expect((await page.locator('body').innerText())).not.toMatch(/\bXP\b/);

  // İlk değerlendirme bildirimi "+1 çentik" olmalı
  await page.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page.waitForTimeout(450);
  await expect(page.locator('.toast')).toContainText('+1 çentik');
  expect((await page.locator('body').innerText())).not.toMatch(/\bXP\b/);

  // Destem ve Detay paneli
  await page.locator('.bookmark-btn').click();
  await page.waitForTimeout(150);
  await page.locator('nav.bottom-nav button').nth(1).click();
  await page.waitForSelector('.tile-main');
  await page.waitForTimeout(200);
  expect((await page.locator('body').innerText())).not.toMatch(/\bXP\b/);

  await page.locator('.tile-main').first().click();
  await page.waitForSelector('dialog.detail-sheet[open]');
  expect((await page.locator('body').innerText())).not.toMatch(/\bXP\b/);
  await page.locator('.sheet-close').click();

  // Çetele ekranı
  await page.locator('nav.bottom-nav button').nth(2).click();
  await page.waitForSelector('.stats-grid');
  await page.waitForTimeout(250);

  const ceteleText = await page.locator('body').innerText();
  expect(ceteleText).not.toMatch(/\bXP\b/);
  await expect(page.locator('.view-heading .eyebrow')).toHaveText('öğrenme özeti', {
    useInnerText: true,
  });
  await expect(page.locator('.stat-card')).toHaveCount(3);
  await expect(page.locator('.stat-card').nth(0).locator('strong')).toHaveText('1 / 96');
  await expect(page.locator('.stat-card').nth(0).locator('span')).toHaveText(
    'Çentik: Keşfettiğin terim'
  );

  // İlk kart iki sütuna yayılmış olmalı
  const widths = await page.evaluate(() => {
    const cards = document.querySelectorAll('.stat-card');
    return {
      wide: cards[0].getBoundingClientRect().width,
      second: cards[1].getBoundingClientRect().width,
    };
  });
  expect(widths.wide).toBeGreaterThan(widths.second * 1.5);
});

test('#20 IndexedDB açılamadığında uygulama hazır olur, [role="alert"] uyarısı görünür ve axe-core temizdir', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const origOpen = indexedDB.open.bind(indexedDB);
    indexedDB.open = () => {
      throw new Error('IndexedDB devre dışı');
    };
    void origOpen;
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();
  await expect(page.locator('.storage-warning-banner[role="alert"]')).toBeVisible();
  await expect(page.locator('.mode-switch')).toBeInViewport();

  await page.waitForTimeout(300);
  const axe = await new AxeBuilder({ page }).analyze();
  expect(axe.violations).toEqual([]);
});

test('K5: sayfa başlığı ve manifest adı "Tipografi Oyunu" olarak ayarlıdır', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveTitle('Tipografi Oyunu');

  const manifest = await page.evaluate(async () => {
    const res = await fetch('/manifest.webmanifest');
    return res.json() as Promise<{ name: string; short_name: string }>;
  });
  expect(manifest.name).toBe('Tipografi Oyunu');
  expect(manifest.short_name).toBe('Tipografi Oyunu');
});
