import { expect, test } from '@playwright/test';

const VIEWPORTS = [
  { name: '320x568', width: 320, height: 568, checkNoHorizontalOverflow: true },
  { name: '375x667', width: 375, height: 667, checkNoHorizontalOverflow: true },
  { name: '390x844', width: 390, height: 844, checkNoHorizontalOverflow: true },
  { name: '844x390', width: 844, height: 390, checkNoHorizontalOverflow: true },
];

for (const vp of VIEWPORTS) {
  test(`viewport smoke (${vp.name}): açılış, taşma ve klavye kısayolları`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text());
    });

    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('/');
    await expect(page.locator('.term-card')).toBeVisible();
    await expect(page.locator('.deck-position')).toHaveText('01 / 96');

    if (vp.checkNoHorizontalOverflow) {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 1
      );
      expect(overflow, `Horizontal overflow on ${vp.name}`).toBe(false);
    }

    // Boşluk ile kart çevirme
    await page.keyboard.press(' ');
    await expect(page.locator('.term-card')).toHaveClass(/flipped/);
    await page.keyboard.press(' ');
    await expect(page.locator('.term-card')).not.toHaveClass(/flipped/);

    // Sağ ok ile ilerleme
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(450);
    await expect(page.locator('.deck-position')).toHaveText('02 / 96');

    expect(errors, `Console/page errors on ${vp.name}`).toEqual([]);
  });
}

test('yarım kalan mini test sayfa yenilemesinde sürer', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();

  for (let i = 0; i < 5; i += 1) {
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(450);
  }

  await expect(page.locator('.quiz-card')).toBeVisible();
  const q1Prompt = await page.locator('.quiz-prompt').textContent();

  await page.reload();
  await expect(page.locator('.quiz-card')).toBeVisible();
  await expect(page.locator('.quiz-prompt')).toHaveText(q1Prompt ?? '');
});

test('Destem gezintisi ana destenin turunu ve yanıtlanmış mini test sorusunu korur', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 23, 12) });
  await page.goto('/');
  await expect(page.locator('.term-card')).toBeVisible();
  const collection = page.getByRole('button', { name: 'Destem', exact: true });
  const start = page.getByRole('button', { name: 'Bu desteyle çalış' });
  const evaluate = async () => {
    await page.keyboard.press('ArrowRight');
    await page.clock.fastForward(500);
  };
  await page.locator('.bookmark-btn').click();
  for (let i = 0; i < 4; i++) await evaluate();
  await expect(page.locator('.deck-position')).toHaveText('05 / 96');
  await collection.click();
  await start.click();
  await page.getByRole('button', { name: 'Ana deste', exact: true }).click();
  await expect(page.locator('.deck-position')).toHaveText('05 / 96');
  await evaluate();
  await page.locator('.quiz-option, .visual-option-card').first().click();
  await expect(page.locator('.quiz-feedback')).toBeVisible();
  const feedback = await page.locator('.quiz-feedback').textContent() ?? '';
  await collection.click();
  await start.click();
  await expect(page.locator('.quiz-feedback')).toHaveText(feedback);
  await collection.click();
  await page.locator('.tile-main').first().click();
  await page.getByRole('button', { name: 'Kartta aç' }).click();
  await expect(page.locator('.quiz-feedback')).toHaveText(feedback);
  await page.getByRole('button', { name: 'Şimdilik geç' }).click();
  await collection.click();
  await start.click();
  await expect(page.locator('.deck-position')).toHaveText('01 / 01');
});
