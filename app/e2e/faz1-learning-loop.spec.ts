import { expect, test, type Page } from '@playwright/test';

async function waitForReady(page: Page) {
  await expect(page.locator('.term-card')).toBeVisible();
  await expect(page.locator('.deck-position')).toHaveText(/\d{2} \/ \d{2}/);
}

async function readProgressMetrics(page: Page) {
  await page.getByRole('button', { name: 'Çetele' }).click();
  await expect(page.getByRole('heading', { name: 'Çetele' })).toBeVisible();

  const dailyText = (await page.locator('.daily-goal-top strong').textContent())?.trim() ?? '';
  const statCards = page.locator('.stat-card');
  const centikText = (await statCards.nth(0).locator('strong').textContent())?.trim() ?? '';
  const centikMatch = centikText.match(/^(\d+)\s*\/\s*\d+$/);
  const dueText = (await statCards.nth(2).locator('strong').textContent())?.trim() ?? '';

  const repeatRow = page.locator('.info-row', { hasText: 'Tekrar listesinde' }).locator('strong');
  const knownRow = page.locator('.info-row', { hasText: '“Biliyorum” beyanın' }).locator('strong');
  const repeatText = (await repeatRow.textContent())?.trim() ?? '';
  const knownText = (await knownRow.textContent())?.trim() ?? '';

  await page.getByRole('navigation', { name: 'Ana gezinme' }).getByRole('button', { name: 'Keşfet' }).click();
  await waitForReady(page);

  return {
    daily: dailyText,
    centikText,
    centik: centikMatch ? Number(centikMatch[1]) : Number.NaN,
    due: Number(dueText),
    repeat: Number(repeatText),
    known: Number(knownText),
  };
}

async function getCurrentTitle(page: Page) {
  return ((await page.locator('.card-front .term-title').textContent()) ?? '').trim();
}

test.describe('Faz 1 — Gece yarısı gün değişimi (Hata 3)', () => {
  test('Çetele açıkken gece yarısı günlük hedef yenilenir, toplam çentik korunur', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 23, 23, 59) });
    await page.goto('/');
    await waitForReady(page);
    await page.keyboard.press('ArrowRight');
    await page.clock.fastForward(500);
    await page.getByRole('button', { name: 'Çetele' }).click();
    await expect(page.locator('.daily-goal-top strong')).toHaveText('1 / 5');
    await page.clock.fastForward('00:02:00');
    await expect(page.locator('.daily-goal-top strong')).toHaveText('0 / 5');
    await expect(page.locator('.stat-card-wide strong')).toHaveText('1 / 96');
  });

  test('23:59 da açılan uygulamada gece yarısı geçildikten sonra kart çevirme ve değerlendirme kaybolmaz', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(2026, 11, 23, 23, 59, 0) });
    await page.goto('/');
    await waitForReady(page);

    // 3 kartı "Biliyorum" olarak değerlendir -> 04 / 96, XP = 30
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(450);
    }
    await expect(page.locator('.deck-position')).toHaveText('04 / 96');

    // Gece yarısını geç (2026-12-24 00:01:00)
    await page.clock.fastForward('00:02:00');

    // Kartı çevirmek konumu 01/96'ya atlatmamalı
    await page.keyboard.press(' ');
    await page.waitForTimeout(250);
    await expect(page.locator('.term-card')).toHaveClass(/flipped/);
    await expect(page.locator('.deck-position')).toHaveText('04 / 96');

    // 4. kartı değerlendir -> 05 / 96, çentik = 4 / 96, bugünkü sayaç = 1 / 5
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(450);
    await expect(page.locator('.deck-position')).toHaveText('05 / 96');

    const metrics = await readProgressMetrics(page);
    expect(metrics.centik).toBe(4);
    expect(metrics.centikText).toBe('4 / 96');
    expect(metrics.daily).toBe('1 / 5');
  });
});

test('kişisel deste bitirilip baştan çalışıldığında fazladan çentik verilmez', async ({ page }) => {
  await page.goto('/');
  await waitForReady(page);
  await page.locator('.bookmark-btn').click();
  await page.getByRole('button', { name: 'Destem', exact: true }).click();
  await page.getByRole('button', { name: 'Bu desteyle çalış' }).click();
  await expect(page.locator('.deck-position')).toHaveText('01 / 01');
  for (let run = 0; run < 2; run++) {
    await page.getByRole('button', { name: 'Biliyorum', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Oturum tamamlandı' })).toBeVisible();
    if (run === 0) {
      await page.getByRole('button', { name: 'Bu listeyi baştan çalış' }).click();
      await expect(page.locator('.term-card')).toBeVisible();
      await expect(page.getByRole('button', { name: 'Geri al' })).toBeDisabled();
    }
  }
  await page.getByRole('button', { name: 'Ana desteye dön' }).click();
  await expect(page.locator('.deck-position')).toHaveText('01 / 96');
  expect((await readProgressMetrics(page)).centik).toBe(1);
});

test.describe('Faz 1 — Hızlı dokunuş ve klavye tekrarı kilidi (Hata 4)', () => {
  test('1) Kaydırdıktan 60 ms sonra Biliyorum düğmesine basınca yalnızca ilk kart işaretlenir', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForReady(page);

    const card = page.locator('.term-card');
    const box = await card.boundingBox();
    expect(box).not.toBeNull();
    const startX = box!.x + box!.width / 2;
    const startY = box!.y + box!.height * 0.4;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX + 160, startY, { steps: 6 });
    await page.mouse.up();

    await page.waitForTimeout(60);
    await page.locator('.action-circle.know').click({ force: true });

    await page.waitForTimeout(550);
    await expect(page.locator('.deck-position')).toHaveText('02 / 96');

    const metrics = await readProgressMetrics(page);
    expect(metrics.centik).toBe(1);
    expect(metrics.known).toBe(1);
  });

  test('2) Biliyorum hemen ardından Rastgele düğmesine basınca rastgele kart işaretlenmez', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForReady(page);

    const secondCardTitlePromise = (async () => {
      await page.locator('.action-circle.know').click();
      await page.locator('.action-circle.random').click({ force: true });
      await page.waitForTimeout(550);
      return getCurrentTitle(page);
    })();

    const finalTitle = await secondCardTitlePromise;
    expect(finalTitle).toBe('Harf Döşemesi');
    await expect(page.locator('.deck-position')).toHaveText('02 / 96');

    const metrics = await readProgressMetrics(page);
    expect(metrics.centik).toBe(1);
    expect(metrics.known).toBe(1);
  });

  test('3) Tekrar et hemen ardından Geri al düğmesine basınca önceki kart bozulmaz', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForReady(page);

    // 1. kart: Biliyorum -> 2. karta geç
    await page.locator('.action-circle.know').click();
    await page.waitForTimeout(450);
    await expect(page.locator('.deck-position')).toHaveText('02 / 96');

    // 2. kart: Tekrar et ve hemen ardından Geri al (yok sayılmalı)
    await page.locator('.action-circle.repeat').click();
    await page.locator('.action-circle.undo').click({ force: true });
    await page.waitForTimeout(550);

    await expect(page.locator('.deck-position')).toHaveText('03 / 96');
    const metrics = await readProgressMetrics(page);
    expect(metrics.known).toBe(1);
    expect(metrics.repeat).toBe(1);
    expect(metrics.centik).toBe(2);
    expect(metrics.centikText).toBe('2 / 96');
  });

  test('4) Biliyorum hemen ardından ilişkili terime dokununca yalnızca ilk kart işaretlenir', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForReady(page);

    // Arka yüzü aç ki ilişkili terim kapsülleri görünsün
    await page.locator('.action-circle.flip').click();
    await expect(page.locator('.term-card')).toHaveClass(/flipped/);

    const relatedBtn = page.locator('.card-related button').first();
    await expect(relatedBtn).toBeVisible();

    await page.locator('.action-circle.know').click();
    await relatedBtn.click({ force: true });
    await page.waitForTimeout(550);

    await expect(page.locator('.deck-position')).toHaveText('02 / 96');
    const metrics = await readProgressMetrics(page);
    expect(metrics.centik).toBe(1);
    expect(metrics.known).toBe(1);
  });

  test('5) Sağ ok tuşunu basılı tutmak tek kart işaretler', async ({ page }) => {
    await page.goto('/');
    await waitForReady(page);

    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: false, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true }));
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true }));
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true }));
    });

    await page.waitForTimeout(500);
    await expect(page.locator('.deck-position')).toHaveText('02 / 96');

    const metrics = await readProgressMetrics(page);
    expect(metrics.centik).toBe(1);
    expect(metrics.known).toBe(1);
  });
});
