import { expect, test, type Page } from '@playwright/test';

async function waitForReady(page: Page) {
  await expect(page.locator('.term-card')).toBeVisible();
  await expect(page.locator('.deck-position')).toHaveText(/\d{2} \/ \d{2}/);
}

test.describe('Faz 2 — Etkileşim ve düzen doğrulaması', () => {
  test('#5 arka yüzde metne dokununca çevrilir, yatay kaydırma değerlendirir, taşma işareti görünür', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 375, height: 667 });
    await page.goto('/');
    await waitForReady(page);

    // 3 kart ilerle -> 4. kart (5. değerlendirme mini testi açmasın)
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(420);
    }
    await page.keyboard.press(' ');
    await page.waitForTimeout(700);
    await expect(page.locator('.term-card')).toHaveClass(/flipped/);

    // 1) .back-body içine dokunma kartı geri çevirmeli
    const backBody = page.locator('.back-body');
    const bbBox = await backBody.boundingBox();
    expect(bbBox).not.toBeNull();
    await page.mouse.click(bbBox!.x + bbBox!.width * 0.5, bbBox!.y + Math.min(bbBox!.height * 0.4, 80));
    await expect(page.locator('.term-card')).not.toHaveClass(/flipped/);

    // 2) Yeniden arka yüze çevir ve .back-body içinden yatay kaydır
    await page.keyboard.press(' ');
    await page.waitForTimeout(700);
    const beforePos = (await page.locator('.deck-position').textContent())?.trim();
    const bbBox2 = await backBody.boundingBox();
    const sx = bbBox2!.x + bbBox2!.width * 0.5;
    const sy = bbBox2!.y + Math.min(bbBox2!.height * 0.4, 80);
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx + 150, sy, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(500);
    const afterPos = (await page.locator('.deck-position').textContent())?.trim();
    expect(afterPos).not.toBe(beforePos);

    // 3) Hatırla modunda .study-definition dokunuşu kartı çevirmeli
    await page.locator('.mode-switch button', { hasText: 'Hatırla' }).click();
    const studyDef = page.locator('.study-definition');
    await expect(studyDef).toBeVisible();
    await studyDef.click();
    await expect(page.locator('.term-card')).toHaveClass(/flipped/);
  });

  test('#5 320x568 ekranında taşan arka yüz metninde dikey kaydırma ve devam işareti çalışır', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await waitForReady(page);

    // İlk taşan arka yüzü bul
    let foundOverflow = false;
    for (let i = 0; i < 4; i += 1) {
      await page.keyboard.press(' ');
      await page.waitForTimeout(650);
      const overflows = await page.evaluate(() => {
        const el = document.querySelector('.back-body');
        return el ? el.scrollHeight - el.clientHeight > 8 : false;
      });
      if (overflows) {
        foundOverflow = true;
        break;
      }
      await page.keyboard.press(' ');
      await page.waitForTimeout(400);
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(420);
    }

    expect(foundOverflow).toBe(true);
    await expect(page.locator('.back-scroll-hint')).toBeVisible();

    const scrolled = await page.evaluate(() => {
      const el = document.querySelector('.back-body')!;
      el.scrollTop = el.scrollHeight;
      el.dispatchEvent(new Event('scroll'));
      return el.scrollTop;
    });
    expect(scrolled).toBeGreaterThan(0);
    await expect(page.locator('.back-scroll-hint')).toBeHidden();
  });

  test('#6 Boşluk tuşu odaktaki düğmeyi çalıştırır, kartı çevirmez', async ({ page }) => {
    await page.goto('/');
    await waitForReady(page);

    // Yer imi düğmesi odaktayken Boşluk yer imini açmalı, kartı çevirmemeli
    const bookmarkBtn = page.locator('.bookmark-btn');
    await bookmarkBtn.focus();
    await page.keyboard.press(' ');
    await expect(bookmarkBtn).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.term-card')).not.toHaveClass(/flipped/);

    // Alt menüde Destem odaktayken Boşluk Destem ekranına geçmeli
    const collectionBtn = page
      .getByRole('navigation', { name: 'Ana gezinme' })
      .getByRole('button', { name: 'Destem' });
    await collectionBtn.focus();
    await page.keyboard.press(' ');
    await expect(page.getByRole('heading', { name: 'Destem' })).toBeVisible();

    // Keşfet ekranına dön, kart odaktayken Boşluk kartı çevirmeli
    await page
      .getByRole('navigation', { name: 'Ana gezinme' })
      .getByRole('button', { name: 'Keşfet' })
      .click();
    await waitForReady(page);
    await page.locator('.term-card').focus();
    await page.keyboard.press(' ');
    await expect(page.locator('.term-card')).toHaveClass(/flipped/);
  });

  test('#8 ARALIK örneği 390px de okunaklı büyüklükte olur ve 320px en geniş döşemede taşmaz', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/');
    await waitForReady(page);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(500);
    await expect(page.locator('.card-front .term-title')).toHaveText('Harf Döşemesi');

    const metrics390 = await page.evaluate(() => {
      const text = document.querySelector('.card-front .sample-text')!;
      const specimen = document.querySelector('.card-front .specimen')!;
      return {
        fontSize: parseFloat(getComputedStyle(text).fontSize),
        textW: text.getBoundingClientRect().width,
        specimenW: specimen.getBoundingClientRect().width,
      };
    });
    expect(metrics390.fontSize).toBeGreaterThanOrEqual(48);
    expect(metrics390.textW).toBeLessThanOrEqual(metrics390.specimenW + 2);

    // 320x568 en geniş döşeme (+14)
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForTimeout(200);
    await page.locator('.specimen-control input[type="range"]').fill('14');
    await page.waitForTimeout(150);

    const metrics320 = await page.evaluate(() => {
      const text = document.querySelector('.card-front .sample-text')!;
      const specimen = document.querySelector('.card-front .specimen')!;
      const tr = text.getBoundingClientRect();
      const sr = specimen.getBoundingClientRect();
      return {
        fontSize: parseFloat(getComputedStyle(text).fontSize),
        leftOk: tr.left >= sr.left - 2,
        rightOk: tr.right <= sr.right + 2,
        noPageOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
      };
    });
    expect(metrics320.leftOk).toBe(true);
    expect(metrics320.rightOk).toBe(true);
    expect(metrics320.noPageOverflow).toBe(true);
  });

  test('#9 açılışta IndexedDB yüklenene kadar yanlış kart (Uyumlama) anlık görünmez', async ({
    page,
  }) => {
    await page.goto('/');
    await waitForReady(page);

    // 3 kart değerlendir -> kayıtlı kart 4. kart (Değişken Yazıtipi)
    for (let i = 0; i < 3; i += 1) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(450);
    }
    const savedTitle = (await page.locator('.card-front .term-title').textContent())?.trim();
    expect(savedTitle).toBe('Değişken Yazıtipi');

    await page.addInitScript(() => {
      const seen: string[] = [];
      (window as unknown as { __seenFrontTitles: string[] }).__seenFrontTitles = seen;
      const record = () => {
        const el = document.querySelector('.card-front .term-title');
        const txt = el?.textContent?.trim();
        if (txt && seen[seen.length - 1] !== txt) {
          seen.push(txt);
        }
      };
      const obs = new MutationObserver(record);
      obs.observe(document, { childList: true, subtree: true, characterData: true });
      record();
      document.addEventListener('DOMContentLoaded', record);
    });

    await page.reload();
    await expect(page.locator('.card-front .term-title')).toHaveText('Değişken Yazıtipi');

    const seenTitles = await page.evaluate(
      () => (window as unknown as { __seenFrontTitles: string[] }).__seenFrontTitles
    );
    expect(seenTitles).not.toContain('Uyumlama');
    expect(seenTitles).toContain('Değişken Yazıtipi');
  });
});
