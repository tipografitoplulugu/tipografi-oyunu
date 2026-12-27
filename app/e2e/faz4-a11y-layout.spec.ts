import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { QuestionPool, TermDataset } from '../src/types';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rawTerms = JSON.parse(readFileSync(resolve(__dirname, '../src/data/terms.json'), 'utf8')) as TermDataset;
const rawQuestions = JSON.parse(readFileSync(resolve(__dirname, '../src/data/questions.json'), 'utf8')) as QuestionPool;

const allIds = rawTerms.terms.map((t) => t.id);
const tavanQ = rawQuestions.visual.find((q) => q.id === 'q-v-uyumlama-tavan')!;
const conceptQ = rawQuestions.concept[0];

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

// Yarı saydam bir kare ölçülmesin diye sonlu animasyon ve geçişlerin bitmesi beklenir.
async function analyzeSettled(page: Page) {
  await page.evaluate(async () => {
    const finite = document
      .getAnimations()
      .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity);
    await Promise.all(finite.map((a) => a.finished.catch(() => undefined)));
  });
  return new AxeBuilder({ page }).analyze();
}

async function assertMinFontSize11(page: Page, label: string) {
  const small = await page.evaluate(() => {
    const issues: string[] = [];
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let node: Node | null;
    while ((node = walker.nextNode())) {
      if (!node.textContent?.trim()) continue;
      const el = node.parentElement;
      if (!el) continue;
      if (el.closest('.sr-only, .sample-cap-anchor, [aria-hidden="true"]')) continue;
      const rect = el.getBoundingClientRect();
      if (rect.width === 0 || rect.height === 0) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || Number(cs.opacity) === 0 || cs.display === 'none') continue;
      const fs = parseFloat(cs.fontSize);
      if (fs < 10.9) {
        issues.push(`${el.tagName}.${el.className}: ${fs}px ("${node.textContent.trim().slice(0, 24)}")`);
      }
    }
    return Array.from(new Set(issues));
  });
  expect(small, `11px altı metin (${label}): ${small.join(', ')}`).toEqual([]);
}

function rectsOverlap(
  a: { left: number; top: number; right: number; bottom: number },
  b: { left: number; top: number; right: number; bottom: number }
): boolean {
  return a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
}

test('#15 axe-core 4 kategoride (ön, arka, Hatırla), Destem, Çetele, Detay ve Quiz ekranlarında ihlal bildirmez', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');

  const categorySamples: Array<[string, string]> = [
    ['uyumlama', 'Dizgi'],
    ['x-yuksekligi', 'Anatomi'],
    ['degisken-yazitipi', 'Yazı tasarımı'],
    ['orta-tire', 'Noktalama işareti'],
    ['tipografi', 'Genel'],
  ];

  for (const [termId, cat] of categorySamples) {
    await seedDb(
      page,
      {
        currentDeckIds: allIds,
        deckIndex: allIds.indexOf(termId),
        currentTermId: termId,
        deckCompletedMessage: null,
        customDeckFilter: null,
        mode: 'explore',
        roundEvaluatedIds: [],
        usedQuestionIds: [],
        activeQuiz: null,
        lastSessionDate: todayKey(),
        sessionInitialized: true,
        swipeHintSeen: true,
      },
      [
        {
          termId: 'uyumlama',
          saved: true,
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
    await page.waitForSelector('.term-card');
    await page.waitForTimeout(150);

    // Ön yüz (Keşfet)
    const frontAxe = await analyzeSettled(page);
    expect(frontAxe.violations, `${cat} ön yüz`).toEqual([]);
    await assertMinFontSize11(page, `${cat} ön yüz`);

    // Arka yüz
    await page.locator('.action-circle.flip').click();
    await page.waitForTimeout(300);
    const backAxe = await analyzeSettled(page);
    expect(backAxe.violations, `${cat} arka yüz`).toEqual([]);
    await assertMinFontSize11(page, `${cat} arka yüz`);

    // Hatırla modu
    await page.getByRole('button', { name: 'Hatırla', exact: true }).click();
    await page.waitForTimeout(150);
    const studyAxe = await analyzeSettled(page);
    expect(studyAxe.violations, `${cat} Hatırla`).toEqual([]);
    await assertMinFontSize11(page, `${cat} Hatırla`);
  }

  // Destem + Detay paneli
  await page.locator('nav.bottom-nav button').nth(1).click();
  await page.waitForSelector('.tile-main');
  await page.waitForTimeout(380);
  const colAxe = await analyzeSettled(page);
  expect(colAxe.violations, 'Destem').toEqual([]);
  await assertMinFontSize11(page, 'Destem');

  await page.locator('.tile-main').first().click();
  await page.waitForSelector('dialog.detail-sheet[open]');
  await page.waitForTimeout(380);
  const detailAxe = await analyzeSettled(page);
  expect(detailAxe.violations, 'TermDetailSheet').toEqual([]);
  await assertMinFontSize11(page, 'TermDetailSheet');
  await page.locator('.sheet-close').click();

  // Çetele
  await page.locator('nav.bottom-nav button').nth(2).click();
  await page.waitForSelector('.daily-goal-card');
  await page.waitForTimeout(380);
  const progAxe = await analyzeSettled(page);
  expect(progAxe.violations, 'Çetele').toEqual([]);
  await assertMinFontSize11(page, 'Çetele');

  // Mini test (kavram + görsel)
  for (const [label, q] of [
    ['Quiz kavram', conceptQ],
    ['Quiz görsel', tavanQ],
  ] as const) {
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
        id: `quiz-axe-${q.id}`,
        items: [{ question: q }],
        currentIndex: 0,
        completed: false,
        skipped: false,
        createdAt: Date.now(),
      },
      lastSessionDate: todayKey(),
      sessionInitialized: true,
      swipeHintSeen: true,
    });
    await page.reload();
    await page.waitForSelector('.quiz-card');
    await page.waitForTimeout(380);
    const preAxe = await analyzeSettled(page);
    expect(preAxe.violations, `${label} öncesi`).toEqual([]);
    await assertMinFontSize11(page, `${label} öncesi`);

    const optLocator = q.kind === 'visual' ? '.visual-option-card' : '.quiz-option';
    await page.locator(optLocator).first().click();
    await page.waitForSelector('.quiz-feedback');
    await page.waitForTimeout(380);
    const postAxe = await analyzeSettled(page);
    expect(postAxe.violations, `${label} sonrası`).toEqual([]);
    await assertMinFontSize11(page, `${label} sonrası`);
  }
});

test('#16 ve K6: kısa adlar, tek seferlik kaydırma ipucu, h1, lang=en, aria-hidden ve kalıcı canlı bölgeler', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await page.waitForSelector('.term-card');

  // Keşfet ekranında h1 var
  await expect(page.locator('h1')).toHaveCount(1);

  // Üç ana düğmenin kısa erişilebilir adları
  await expect(page.getByRole('button', { name: 'Tekrar et', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Çevir', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Biliyorum', exact: true })).toBeVisible();

  // Sözlük bağlantısı görünen metinle eşleşiyor
  const dictLabel = await page.locator('.header-dictionary-link').getAttribute('aria-label');
  expect(dictLabel?.startsWith('Sözlük')).toBe(true);

  // lang="en" ve aria-hidden damgalar
  const termEnLangs = await page.locator('.term-en').evaluateAll((els) =>
    els.map((el) => el.getAttribute('lang'))
  );
  expect(termEnLangs.every((l) => l === 'en')).toBe(true);
  expect(await page.locator('.swipe-stamp.stamp-left').getAttribute('aria-hidden')).toBe('true');
  expect(await page.locator('.swipe-stamp.stamp-right').getAttribute('aria-hidden')).toBe('true');

  // Kalıcı toast canlı bölgesi boşken de DOM'da
  await expect(page.locator('.toast[role="status"][aria-live="polite"]')).toHaveCount(1);

  // K6: İlk açılışta görünen ipucu şeridi yoktur; ekran okuyucu metni vardır ve ilk değerlendirmeden sonra kaybolur
  await expect(page.locator('.swipe-hint-bar')).toHaveCount(0);
  const srHint = page.locator('.sr-only.swipe-hint-sr[role="note"]');
  await expect(srHint).toHaveCount(1);
  await expect(srHint).toHaveText('Sola kaydır: Tekrar et · Sağa kaydır: Biliyorum · Dokun: Çevir');
  await page.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page.waitForTimeout(420);
  await expect(page.locator('.swipe-hint-bar')).toHaveCount(0);
  await expect(srHint).toHaveCount(0);
  await page.reload();
  await page.waitForSelector('.term-card');
  await expect(page.locator('.swipe-hint-bar')).toHaveCount(0);
  await expect(srHint).toHaveCount(0);

  // Görsel soru seçenekleri parametreli aria-label taşır & geri bildirim canlı bölgesi baştan DOM'da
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
      id: 'quiz-a11y-labels',
      items: [{ question: tavanQ }],
      currentIndex: 0,
      completed: false,
      skipped: false,
      createdAt: Date.now(),
    },
    lastSessionDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });
  await page.reload();
  await page.waitForSelector('.quiz-card');
  await expect(page.locator('.quiz-feedback-region[role="status"][aria-live="polite"]')).toHaveCount(1);

  const optionLabels = await page
    .locator('.visual-option-card')
    .evaluateAll((els) => els.map((el) => el.getAttribute('aria-label') || ''));
  expect(optionLabels[0]).not.toMatch(/^\d+\. görsel seçenek$/);
  expect(optionLabels[1]).not.toMatch(/^\d+\. görsel seçenek$/);
  expect(optionLabels.join(' ')).toMatch(/uyumlama|döşeme|piksel/i);
});

test('#17 kısa ekranlarda (844x390 ve 683x384) kart ve kontroller görünür, toast düğmeleri örtmez', async ({
  page,
}) => {
  for (const vp of [
    { width: 844, height: 390 },
    { width: 683, height: 384 },
  ]) {
    await page.setViewportSize(vp);
    await page.goto('/');
    await page.waitForSelector('.term-card');
    await page.waitForTimeout(150);

    const check = await page.evaluate(() => {
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const selectors = [
        '.term-title',
        '.specimen',
        '.specimen-control input[type="range"]',
        '.action-circle.repeat',
        '.action-circle.flip',
        '.action-circle.know',
      ];
      return selectors.map((sel) => {
        const el = document.querySelector(sel);
        if (!el) return { sel, missing: true, h: 0, inView: false };
        const r = el.getBoundingClientRect();
        return {
          sel,
          missing: false,
          h: r.height,
          inView: r.top >= -1 && r.left >= -1 && r.right <= vw + 1 && r.bottom <= vh + 1,
        };
      });
    });

    for (const item of check) {
      expect(item.missing, `${vp.width}x${vp.height} ${item.sel} eksik`).toBe(false);
      expect(item.h, `${vp.width}x${vp.height} ${item.sel} çok kısa`).toBeGreaterThanOrEqual(16);
      expect(item.inView, `${vp.width}x${vp.height} ${item.sel} viewport dışında`).toBe(true);
    }
  }

  // Toast düğmeleri örtmemeli (390x844)
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await page.waitForSelector('.term-card');
  await page.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page.waitForTimeout(420);
  const overlapCheck = await page.evaluate(() => {
    const t = document.querySelector('.toast')!.getBoundingClientRect();
    const a = document.querySelector('.card-actions')!.getBoundingClientRect();
    return { t: { left: t.left, top: t.top, right: t.right, bottom: t.bottom }, a: { left: a.left, top: a.top, right: a.right, bottom: a.bottom } };
  });
  expect(rectsOverlap(overlapCheck.t, overlapCheck.a), 'Toast düğmeleri örtüyor').toBe(false);

  // 320x568 mini test geri bildirimi görünür alana kaydırılmalı
  await page.setViewportSize({ width: 320, height: 568 });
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
      id: 'quiz-scroll-320',
      items: [{ question: tavanQ }],
      currentIndex: 0,
      completed: false,
      skipped: false,
      createdAt: Date.now(),
    },
    lastSessionDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });
  await page.reload();
  await page.waitForSelector('.quiz-card');
  await page.locator('.visual-option-card').first().click();
  await page.waitForTimeout(450);
  const fb = await page.evaluate(() => {
    const r = document.querySelector('.quiz-feedback')!.getBoundingClientRect();
    return { top: r.top, bottom: r.bottom, vh: window.innerHeight };
  });
  expect(fb.top).toBeGreaterThanOrEqual(0);
  expect(fb.bottom).toBeLessThanOrEqual(fb.vh + 2);
});

test('kart alt kenarı (.stack-back) ile buton satırı arasında yeterli boşluk bulunur', async ({
  page,
}) => {
  const viewports = [
    { width: 320, height: 568, minGap: 10 },
    { width: 375, height: 667, minGap: 10 },
    { width: 390, height: 844, minGap: 12 },
    { width: 700, height: 960, minGap: 12 },
  ];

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
    activeQuiz: null,
    lastSessionDate: todayKey(),
    sessionInitialized: true,
    swipeHintSeen: true,
  });

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.reload();
    await page.waitForSelector('.term-card');
    await page.waitForTimeout(150);

    const metrics = await page.evaluate(() => {
      const stack = document.querySelector('.stack-back')!.getBoundingClientRect();
      const knowBtn = document.querySelector('.card-actions .action-circle.know')!.getBoundingClientRect();
      const actions = document.querySelector('.card-actions')!.getBoundingClientRect();
      return {
        stackBottom: stack.bottom,
        btnTop: knowBtn.top,
        actionsTop: actions.top,
        gap: knowBtn.top - stack.bottom,
      };
    });

    expect(
      metrics.gap,
      `${vp.width}x${vp.height} .stack-back alt kenarı (${metrics.stackBottom.toFixed(1)}) ile .action-circle.know üst kenarı (${metrics.btnTop.toFixed(1)}) arası boşluk yetersiz: ${metrics.gap.toFixed(1)}px`
    ).toBeGreaterThanOrEqual(vp.minGap);
  }
});

test('320x568: "Noktalama işareti" etiketi taşmaz/çakışmaz ve "Genel" (#D3E3E0) axe kontrastı temizdir', async ({
  page,
}) => {
  const rawGen = JSON.parse(
    readFileSync(resolve(__dirname, '../src/data/generated-questions.json'), 'utf8')
  ) as { concept: Array<{ id: string; termId: string; kind: string; prompt: string; options: Array<{ id: string; label: string }>; correctOptionId: string; explanation: string }> };
  const allConcept = [...rawQuestions.concept, ...rawGen.concept];
  const ortaTireQ = allConcept.find((q) => q.termId === 'orta-tire')!;
  const tipografiQ = allConcept.find((q) => q.termId === 'tipografi')!;

  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/');
  await page.waitForSelector('.term-card');

  // 1) orta-tire ön yüz ve arka yüz
  await seedDb(
    page,
    {
      currentDeckIds: allIds,
      deckIndex: allIds.indexOf('orta-tire'),
      currentTermId: 'orta-tire',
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
    },
    [
      {
        termId: 'orta-tire',
        saved: true,
        selfStatus: 'none',
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 0,
        updatedAt: Date.now(),
      },
      {
        termId: 'tipografi',
        saved: true,
        selfStatus: 'none',
        seen: true,
        discoveryXpAwarded: true,
        verifiedCorrectCount: 0,
        verifiedWrongCount: 0,
        isVerifiedMastered: false,
        srsStage: 0,
        updatedAt: Date.now(),
      },
    ]
  );
  await page.reload();
  await page.waitForSelector('.term-card');
  await page.waitForTimeout(200);

  const frontCheck = await page.evaluate(() => {
    const tag = document.querySelector('.card-front .category-tag') as HTMLElement;
    const bm = document.querySelector('.bookmark-btn') as HTMLElement;
    const card = document.querySelector('.card-front') as HTMLElement;
    const tr = tag.getBoundingClientRect();
    const br = bm.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    return {
      text: tag.textContent?.trim() ?? '',
      tagOverflow: tag.scrollWidth > tag.clientWidth + 1,
      outsideCard: tr.right > cr.right + 1 || tr.left < cr.left - 1,
      overlapsBookmark: tr.left < br.right && tr.right > br.left && tr.top < br.bottom && tr.bottom > br.top,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  expect(frontCheck.text).toBe('Noktalama işareti');
  expect(frontCheck.tagOverflow, 'ön yüz etiket taşmamalı').toBe(false);
  expect(frontCheck.outsideCard, 'ön yüz etiket kart dışına çıkmamalı').toBe(false);
  expect(frontCheck.overlapsBookmark, 'ön yüz etiket kaydet düğmesine değmemeli').toBe(false);
  expect(frontCheck.docOverflow, 'ön yüz yatay taşma olmamalı').toBe(false);

  // Arka yüz
  await page.locator('.action-circle.flip').click();
  await page.waitForTimeout(300);
  const backCheck = await page.evaluate(() => {
    const tag = document.querySelector('.card-back .category-tag') as HTMLElement;
    const card = document.querySelector('.card-back') as HTMLElement;
    const tr = tag.getBoundingClientRect();
    const cr = card.getBoundingClientRect();
    return {
      text: tag.textContent?.trim() ?? '',
      tagOverflow: tag.scrollWidth > tag.clientWidth + 1,
      outsideCard: tr.right > cr.right + 1,
    };
  });
  expect(backCheck.text).toBe('Noktalama işareti');
  expect(backCheck.tagOverflow, 'arka yüz etiket taşmamalı').toBe(false);
  expect(backCheck.outsideCard, 'arka yüz etiket kart dışına çıkmamalı').toBe(false);

  // 2) Destem listesi + Terim ayrıntı paneli (320x568)
  await page.getByRole('navigation', { name: 'Ana gezinme' }).getByRole('button', { name: 'Destem' }).click();
  await page.waitForSelector('.term-tile');
  const destemCheck = await page.evaluate(() => {
    const tiles = Array.from(document.querySelectorAll('.term-tile'));
    const ortaTile = tiles.find((el) => el.textContent?.includes('Orta Tire'));
    if (!ortaTile) return { found: false };
    const bottom = ortaTile.querySelector('.tile-bottom') as HTMLElement;
    const label = bottom.querySelector('span') as HTMLElement;
    const saveBtn = bottom.querySelector('.tile-action-btn') as HTMLElement;
    const lr = label.getBoundingClientRect();
    const sr = saveBtn.getBoundingClientRect();
    return {
      found: true,
      labelText: label.textContent?.trim() ?? '',
      overlapsSave: lr.left < sr.right && lr.right > sr.left && lr.top < sr.bottom && lr.bottom > sr.top,
      tileOverflow: ortaTile.scrollWidth > ortaTile.clientWidth + 1,
      docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
    };
  });
  expect(destemCheck.found).toBe(true);
  expect(destemCheck.labelText).toBe('Noktalama işareti');
  expect(destemCheck.overlapsSave, 'Destem satırında etiket kaydet düğmesine değmemeli').toBe(false);
  expect(destemCheck.tileOverflow, 'Destem kartı yatay taşmamalı').toBe(false);
  expect(destemCheck.docOverflow, 'Destem yatay taşmamalı').toBe(false);

  await page.waitForTimeout(380);
  const destemAxe = await analyzeSettled(page);
  expect(destemAxe.violations, 'Destem 320x568 axe').toEqual([]);

  // Ayrıntı paneli (orta-tire)
  await page.locator('.term-tile', { hasText: 'Orta Tire' }).locator('.tile-main').click();
  await page.waitForSelector('dialog.detail-sheet[open]');
  await page.waitForTimeout(200);
  const detailCheck = await page.evaluate(() => {
    const dialog = document.querySelector('dialog.detail-sheet') as HTMLElement;
    const tag = dialog.querySelector('.category-tag') as HTMLElement;
    const closeBtn = dialog.querySelector('.sheet-close') as HTMLElement;
    const tr = tag.getBoundingClientRect();
    const cr = closeBtn.getBoundingClientRect();
    return {
      text: tag.textContent?.trim() ?? '',
      overlapsClose: tr.left < cr.right && tr.right > cr.left && tr.top < cr.bottom && tr.bottom > cr.top,
      dialogOverflow: dialog.scrollWidth > dialog.clientWidth + 1,
    };
  });
  expect(detailCheck.text).toBe('Noktalama işareti');
  expect(detailCheck.overlapsClose, 'Detay panelinde etiket kapat düğmesine değmemeli').toBe(false);
  expect(detailCheck.dialogOverflow, 'Detay paneli yatay taşmamalı').toBe(false);

  // 3) Mini test: orta-tire ve tipografi (#D3E3E0) 320x568 axe + taşma
  for (const [label, q] of [
    ['orta-tire quiz', ortaTireQ],
    ['tipografi quiz (Genel #D3E3E0)', tipografiQ],
  ] as const) {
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
        id: `quiz-cat-${q.termId}`,
        items: [{ question: q }],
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
    await page.waitForTimeout(380);
    const quizOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth > window.innerWidth + 1
    );
    expect(quizOverflow, `${label} yatay taşma`).toBe(false);
    const qAxe = await analyzeSettled(page);
    expect(qAxe.violations, `${label} axe`).toEqual([]);
  }
});
