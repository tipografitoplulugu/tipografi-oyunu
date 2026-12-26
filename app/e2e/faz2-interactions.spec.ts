import { expect, test, type Page } from '@playwright/test';

async function waitForReady(page: Page) {
  await expect(page.locator('.term-card')).toBeVisible();
  await expect(page.locator('.deck-position')).toHaveText(/\d{2} \/ \d{2}/);
}

test.describe('Faz 2 — Etkileşim ve düzen doğrulaması', () => {
  test('küçük ekranda Devam sonraki soruyu en baştan açar', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto('/');
    await waitForReady(page);
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('ArrowRight');
      await page.waitForTimeout(400);
    }
    await page.locator('.quiz-option').first().click();
    const card = page.locator('.quiz-card');
    await card.evaluate((el) => { el.scrollTop = el.scrollHeight; });
    await page.getByRole('button', { name: 'Devam' }).click();
    await expect(page.locator('.visual-option-card')).toHaveCount(2);
    await expect.poll(() => card.evaluate((el) => el.scrollTop)).toBe(0);
  });

  test('klavye ile kart değişimi önceki sürüklemeyi sonlandırır', async ({ page }) => {
    await page.clock.install();
    await page.goto('/');
    await waitForReady(page);
    await page.clock.fastForward(600);
    const box = (await page.locator('.term-card').boundingBox())!;
    const x = box.x + box.width / 2;
    const y = box.y + box.height * 0.35;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 120, y, { steps: 5 });
    await expect(page.locator('.term-card')).toHaveClass(/dragging/);
    await page.keyboard.press('ArrowRight');
    await page.clock.fastForward(500);
    await expect(page.locator('.deck-position')).toHaveText('02 / 96');
    await page.mouse.up();
    await page.clock.fastForward(500);
    await expect(page.locator('.deck-position')).toHaveText('02 / 96');
  });

  test('ikinci parmak sürüklemeyi devralmaz ve odak kaybı kartı değerlendirmez', async ({ page }) => {
    await page.goto('/');
    await waitForReady(page);
    const card = page.locator('.term-card');
    const touch = { pointerType: 'touch', pointerId: 1, isPrimary: true, clientX: 60, clientY: 100 };
    await card.dispatchEvent('pointerdown', touch);
    await card.dispatchEvent('pointermove', { ...touch, clientX: 190 });
    const second = { ...touch, pointerId: 2, isPrimary: false };
    await card.dispatchEvent('pointerdown', second);
    await card.dispatchEvent('pointerup', second);
    await expect(card).toHaveClass(/dragging/);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await expect(card).not.toHaveClass(/dragging|flipped/);
    await card.dispatchEvent('pointerup', { ...touch, clientX: 190 });
    await expect(card).not.toHaveClass(/exit-|flipped/);
    await expect(page.locator('.deck-position')).toHaveText('01 / 96');
  });

  test('tarayıcı kısayolları kart değerlendirmez, Destem sekmeleri oklarla seçilir', async ({ page }) => {
    await page.goto('/');
    await waitForReady(page);
    await page.keyboard.press('Control+ArrowRight');
    await page.waitForTimeout(450);
    await expect(page.locator('.deck-position')).toHaveText('01 / 96');
    await page.getByRole('button', { name: 'Destem', exact: true }).click();
    await page.getByRole('tab', { selected: true }).focus();
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByRole('tab', { name: /Bildiklerim/, selected: true })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(page.getByRole('tab', { name: /Kaydettiklerim/, selected: true })).toBeFocused();
  });

  test('Rastgele art arda kullanıldığında son animasyon erken durmaz', async ({ page }) => {
    await page.clock.install();
    await page.goto('/');
    await waitForReady(page);
    const random = page.locator('.action-circle.random');
    await random.click();
    await page.clock.fastForward(350);
    await random.click();
    await page.clock.fastForward(250);
    await expect(random).toHaveClass(/rolling/);
    await page.clock.fastForward(350);
    await expect(random).not.toHaveClass(/rolling/);
  });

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

  test('Harf Döşemesi: kaydırıcı değişirken harf boyutu sabit kalır, yalnızca aralık değişir ve taşma olmaz', async ({
    page,
  }) => {
    const viewports = [
      { name: '320x568', width: 320, height: 568 },
      { name: '375x667', width: 375, height: 667 },
      { name: '390x844', width: 390, height: 844 },
      { name: '844x390', width: 844, height: 390 },
    ];
    const sliderValues = [-4, 0, 7, 14];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await waitForReady(page);
      if (vp.name === '320x568') {
        await page.keyboard.press('ArrowRight');
      }
      await page.waitForTimeout(500);
      await expect(page.locator('.card-front .term-title')).toHaveText('Harf Döşemesi');

      const slider = page.locator('.specimen-control input[type="range"]');
      const results: Array<{
        value: number;
        fontSize: number;
        height: number;
        width: number;
        leftOk: boolean;
        rightOk: boolean;
        noPageOverflow: boolean;
      }> = [];

      for (const v of sliderValues) {
        await slider.fill(String(v));
        await page.waitForTimeout(120);
        const m = await page.evaluate(() => {
          const text = document.querySelector('.card-front .sample-text')!;
          const specimen = document.querySelector('.card-front .specimen')!;
          const tr = text.getBoundingClientRect();
          const sr = specimen.getBoundingClientRect();
          return {
            fontSize: parseFloat(getComputedStyle(text).fontSize),
            height: tr.height,
            width: tr.width,
            leftOk: tr.left >= sr.left - 2,
            rightOk: tr.right <= sr.right + 2,
            noPageOverflow: document.documentElement.scrollWidth <= window.innerWidth + 1,
          };
        });
        results.push({ value: v, ...m });
      }

      const baseFontSize = results[0].fontSize;
      const baseHeight = results[0].height;
      for (const r of results) {
        expect(
          Math.abs(r.fontSize - baseFontSize),
          `${vp.name} v=${r.value} fontSize sabit olmalı (${r.fontSize} vs ${baseFontSize})`
        ).toBeLessThanOrEqual(0.01);
        expect(
          Math.abs(r.height - baseHeight),
          `${vp.name} v=${r.value} height sabit olmalı (${r.height} vs ${baseHeight})`
        ).toBeLessThanOrEqual(0.5);
        expect(r.leftOk, `${vp.name} v=${r.value} sol taşma`).toBe(true);
        expect(r.rightOk, `${vp.name} v=${r.value} sağ taşma`).toBe(true);
        expect(r.noPageOverflow, `${vp.name} v=${r.value} sayfa taşması`).toBe(true);
      }
      for (let i = 1; i < results.length; i += 1) {
        expect(
          results[i].width,
          `${vp.name} genişlik ${results[i - 1].value} -> ${results[i].value} artmalı`
        ).toBeGreaterThan(results[i - 1].width);
      }
    }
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

  test('Satırlama kartında her satır kendi taban çizgisine oturur ve satır aralığı değişince birlikte hareket eder', async ({
    page,
  }) => {
    const viewports = [
      { name: '320x568', width: 320, height: 568 },
      { name: '375x667', width: 375, height: 667 },
      { name: '390x844', width: 390, height: 844 },
      { name: '844x390', width: 844, height: 390 },
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/');
      await waitForReady(page);

      // Her ekran boyutunda doğrudan 3. kart olan Satırlama'yı temiz oturumla aç
      if (vp.name === '320x568') {
        for (let i = 0; i < 2; i += 1) {
          await page.keyboard.press('ArrowRight');
          await page.waitForTimeout(420);
        }
      }
      await expect(page.locator('.card-front .term-title')).toHaveText('Satırlama');
      await expect(page.locator('.specimen-leading-lines')).toBeVisible();
      await page.waitForTimeout(500); // card-enter animasyonu tamamlansın

      const offsetsByRatio: number[][] = [];
      for (const ratio of [1.0, 1.35, 2.0]) {
        await page.locator('#lead-satirlama').fill(String(ratio));
        await page.waitForTimeout(60);

        const metrics = await page.evaluate(() => {
          const box = document.querySelector('.specimen') as HTMLElement;
          const wrap = document.querySelector('.specimen-leading-lines') as HTMLElement;
          const lineEls = Array.from(document.querySelectorAll('.specimen-leading-line'));
          const textEls = Array.from(document.querySelectorAll('.specimen-leading-text'));
          const baseEls = Array.from(document.querySelectorAll('.specimen-leading-baseline'));
          const fontSize = parseFloat(getComputedStyle(wrap).fontSize);

          const lines = lineEls.map((lineEl, idx) => {
            const textEl = textEls[idx] as HTMLElement | undefined;
            const baseEl = baseEls[idx] as HTMLElement | undefined;
            const textNode = textEl?.firstChild;
            let rangeTop = 0;
            let rangeBottom = 0;
            let rangeHeight = 0;
            if (textNode) {
              const range = document.createRange();
              range.selectNodeContents(textNode);
              const rr = range.getBoundingClientRect();
              rangeTop = rr.top;
              rangeBottom = rr.bottom;
              rangeHeight = rr.height;
            }
            const baseTop = baseEl ? baseEl.getBoundingClientRect().top : -1;
            return {
              hasBaseline: Boolean(baseEl),
              wrappedCount: textEl ? textEl.getClientRects().length : lineEl.getClientRects().length,
              rangeTop,
              rangeBottom,
              rangeHeight,
              baseTop,
              offsetFromRangeTop: baseTop - rangeTop,
            };
          });

          return {
            fontSize,
            lines,
            verticalOverflow: box.scrollHeight > box.clientHeight + 2,
            horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
          };
        });

        expect(metrics.lines, `${vp.name} r=${ratio} 3 satır olmalı`).toHaveLength(3);
        expect(metrics.horizontalOverflow, `${vp.name} r=${ratio} yatay taşma`).toBe(false);
        expect(metrics.verticalOverflow, `${vp.name} r=${ratio} dikey taşma`).toBe(false);

        for (let i = 0; i < metrics.lines.length; i += 1) {
          const line = metrics.lines[i];
          expect(line.hasBaseline, `${vp.name} r=${ratio} satır ${i} taban çizgisi eksik`).toBe(true);
          expect(line.wrappedCount, `${vp.name} r=${ratio} satır ${i} tek satırda kalmalı`).toBe(1);
          expect(
            line.baseTop,
            `${vp.name} r=${ratio} satır ${i} taban çizgisi harf kutusunun üst %70'inden aşağıda olmalı`
          ).toBeGreaterThanOrEqual(line.rangeTop + line.rangeHeight * 0.7);
          expect(
            line.baseTop,
            `${vp.name} r=${ratio} satır ${i} taban çizgisi alt uzantıların üstünde kalmalı`
          ).toBeLessThanOrEqual(line.rangeBottom - 1);
        }

        // Ardışık iki taban çizgisi arası fontSize * ratio olmalı
        const expectedStep = metrics.fontSize * ratio;
        expect(
          Math.abs(metrics.lines[1].baseTop - metrics.lines[0].baseTop - expectedStep),
          `${vp.name} r=${ratio} 0->1 satır aralığı`
        ).toBeLessThanOrEqual(1.5);
        expect(
          Math.abs(metrics.lines[2].baseTop - metrics.lines[1].baseTop - expectedStep),
          `${vp.name} r=${ratio} 1->2 satır aralığı`
        ).toBeLessThanOrEqual(1.5);

        offsetsByRatio.push(metrics.lines.map((l) => l.offsetFromRangeTop));
      }

      // 1.00, 1.35 ve 2.00 arasında taban çizgisinin harf üstüne göre ofseti sabit kalmalı
      for (let lineIdx = 0; lineIdx < 3; lineIdx += 1) {
        const vals = offsetsByRatio.map((arr) => arr[lineIdx]);
        expect(
          Math.max(...vals) - Math.min(...vals),
          `${vp.name} satır ${lineIdx} taban çizgisi metinle birlikte hareket etmeli`
        ).toBeLessThanOrEqual(1.5);
      }
    }
  });
});
