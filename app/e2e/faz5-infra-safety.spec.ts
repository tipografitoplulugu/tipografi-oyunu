import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';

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

test('#20 iki sekmede eşzamanlı değerlendirmelerde XP ve günlük sayaç geri gitmez', async ({
  context,
}) => {
  const page1 = await context.newPage();
  const page2 = await context.newPage();

  await page1.goto('/');
  await page2.goto('/');
  await expect(page1.locator('.term-card')).toBeVisible();
  await expect(page2.locator('.term-card')).toBeVisible();

  // Sekme 1: ilk kartı (Uyumlama) "Biliyorum" -> XP 10
  await page1.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page1.waitForTimeout(450);

  // Sekme 2 (yenilemeden): farklı bir kart olan 2. karta geçmeden önce rastgele/ileri -> Harf Döşemesi'ni işaretle
  await page2.getByRole('button', { name: 'Rastgele', exact: true }).click();
  await page2.waitForTimeout(200);
  await page2.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page2.waitForTimeout(550);

  // Her iki sekmede Çetele -> XP 20, günlük 2 / 5 olmalı
  for (const p of [page1, page2]) {
    await p.locator('nav.bottom-nav button').nth(2).click();
    await p.waitForSelector('.daily-goal-card');
    await p.waitForTimeout(350);
    await expect(p.locator('.daily-goal-top strong')).toHaveText('2 / 5');
    const xpText = await p.locator('.stat-card').nth(1).locator('strong').textContent();
    expect(xpText?.trim()).toBe('20');
  }

  await page1.close();
  await page2.close();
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
