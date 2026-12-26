import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import type { TermDataset, TermProgress } from '../src/types';

const __dirname = dirname(fileURLToPath(import.meta.url));
const rawTerms = JSON.parse(
  readFileSync(resolve(__dirname, '../src/data/terms.json'), 'utf8')
) as TermDataset;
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

async function seedRichState(page: Page) {
  const today = todayKey();
  await page.evaluate(
    async ({ ids, todayStr }) => {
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
        const tx = db.transaction(['progress', 'meta'], 'readwrite');
        const pStore = tx.objectStore('progress');
        const mStore = tx.objectStore('meta');
        pStore.clear();
        mStore.clear();

        pStore.put({
          termId: 'uyumlama',
          saved: true,
          selfStatus: 'know',
          seen: true,
          discoveryXpAwarded: true,
          verifiedCorrectCount: 2,
          verifiedWrongCount: 0,
          isVerifiedMastered: true,
          srsStage: 3,
          lastReviewedDate: todayStr,
          nextReviewDate: '2099-01-01',
          updatedAt: Date.now(),
        });
        pStore.put({
          termId: 'harf-dosemesi',
          saved: false,
          selfStatus: 'repeat',
          seen: true,
          discoveryXpAwarded: true,
          verifiedCorrectCount: 0,
          verifiedWrongCount: 1,
          isVerifiedMastered: false,
          srsStage: 0,
          lastReviewedDate: todayStr,
          nextReviewDate: todayStr,
          updatedAt: Date.now(),
        });

        mStore.put(
          {
            xp: 20,
            dailyEvaluatedByDate: { [todayStr]: ['uyumlama', 'harf-dosemesi'] },
            quizAnsweredCount: 3,
            quizCorrectCount: 2,
          },
          'stats'
        );
        mStore.put(
          {
            currentDeckIds: ids,
            deckIndex: 4,
            currentTermId: ids[4],
            deckCompletedMessage: null,
            customDeckFilter: null,
            mode: 'study',
            roundEvaluatedIds: ['uyumlama'],
            usedQuestionIds: ['q-1'],
            activeQuiz: null,
            lastSessionDate: todayStr,
            deckOrderDate: todayStr,
            sessionInitialized: true,
            swipeHintSeen: false,
          },
          'session'
        );

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
    },
    { ids: allIds, todayStr: today }
  );
}

async function readDbSnapshot(page: Page) {
  return page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('tipografi-sozlugu-db', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const result = await new Promise<{
      progress: TermProgress[];
      stats: {
        xp: number;
        dailyEvaluatedByDate: Record<string, string[]>;
        quizAnsweredCount: number;
        quizCorrectCount: number;
      } | null;
      session: {
        deckIndex: number;
        currentTermId?: string | null;
        mode: string;
        swipeHintSeen?: boolean;
      } | null;
    }>((resolve, reject) => {
      const tx = db.transaction(['progress', 'meta'], 'readonly');
      const pReq = tx.objectStore('progress').getAll();
      const sReq = tx.objectStore('meta').get('stats');
      const sessReq = tx.objectStore('meta').get('session');
      tx.oncomplete = () =>
        resolve({
          progress: (pReq.result as TermProgress[]) ?? [],
          stats: sReq.result ?? null,
          session: sessReq.result ?? null,
        });
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    return result;
  });
}

async function openProgressView(page: Page) {
  await page.locator('nav.bottom-nav button').nth(2).click();
  await page.waitForSelector('.storage-note');
  await page.waitForTimeout(380);
  await page.evaluate(() => {
    const view = document.querySelector('section.view');
    if (view) view.scrollTop = view.scrollHeight;
  });
}

test('Vazgeç ve Escape hiçbir veriyi değiştirmez, ilk odak Vazgeçtedir ve kapanınca odak açan düğmeye döner', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedRichState(page);
  await page.reload();
  await page.waitForSelector('.term-card');

  const before = await readDbSnapshot(page);
  await openProgressView(page);

  const trigger = page.getByRole('button', { name: 'İlerlemeyi sıfırla' });
  await trigger.click();

  const dialog = page.locator('dialog.reset-sheet[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(
    'Çentiklerin, tekrar takvimin, test sonuçların ve günlük hedefin silinecek. Bu işlem geri alınamaz.'
  );

  const checkbox = dialog.getByLabel('Yer imlerimi de sil');
  await expect(checkbox).not.toBeChecked();

  const cancelBtn = dialog.getByRole('button', { name: 'Vazgeç' });
  await expect(cancelBtn).toBeFocused();

  // Kutuyu işaretle ve Escape ile vazgeç
  await checkbox.check();
  await expect(checkbox).toBeChecked();
  await page.keyboard.press('Escape');
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();

  // Tekrar aç -> kutu yeniden işaretsiz başlasın; Vazgeç ile kapat
  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(checkbox).not.toBeChecked();
  await expect(cancelBtn).toBeFocused();
  await cancelBtn.click();
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();

  const after = await readDbSnapshot(page);
  expect(after.stats).toEqual(before.stats);
  expect(after.progress).toEqual(before.progress);
  await expect(page.locator('.stat-card').nth(0).locator('strong')).toHaveText('2 / 96');
  await expect(page.locator('.daily-goal-top strong')).toHaveText('2 / 5');
});

test('Sıfırlama (yer imleri korunur): sayfa yenilenir, Keşfet 1. karttan açılır, swipeHintSeen=true olur ve yalnızca saved=true kalır', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedRichState(page);
  await page.reload();
  await page.waitForSelector('.term-card');

  await openProgressView(page);
  await page.getByRole('button', { name: 'İlerlemeyi sıfırla' }).click();
  const dialog = page.locator('dialog.reset-sheet[open]');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByLabel('Yer imlerimi de sil')).not.toBeChecked();

  await Promise.all([
    page.waitForEvent('load'),
    dialog.getByRole('button', { name: 'Sıfırla' }).click(),
  ]);
  await page.waitForSelector('.term-card');
  await page.waitForTimeout(300);

  // İlk kart, Keşfet modu ve swipeHintSeen=true (kaydırma gösterimi başlamaz)
  await expect(page.locator('.card-front .term-title')).toHaveText('Uyumlama');
  await expect(page.locator('.deck-position')).toHaveText('01 / 96');
  await expect(page.locator('.mode-switch button', { hasText: 'Keşfet' })).toHaveClass(/active/);
  await expect(page.locator('.swipe-hint-sr')).toHaveCount(0);

  // IndexedDB doğrulaması
  const snap = await readDbSnapshot(page);
  expect(snap.session?.swipeHintSeen).toBe(true);
  expect(snap.session?.deckIndex).toBe(0);
  expect(snap.session?.currentTermId).toBe('uyumlama');
  expect(snap.session?.mode).toBe('explore');
  expect(snap.stats).toEqual({
    xp: 0,
    dailyEvaluatedByDate: {},
    quizAnsweredCount: 0,
    quizCorrectCount: 0,
  });
  expect(snap.progress).toEqual([
    {
      termId: 'uyumlama',
      saved: true,
      selfStatus: 'none',
      seen: false,
      discoveryXpAwarded: false,
      verifiedCorrectCount: 0,
      verifiedWrongCount: 0,
      isVerifiedMastered: false,
      srsStage: 0,
      updatedAt: 0,
    },
  ]);

  // Çetele değerleri
  await openProgressView(page);
  await expect(page.locator('.daily-goal-top strong')).toHaveText('0 / 5');
  await expect(page.locator('.stat-card').nth(0).locator('strong')).toHaveText('0 / 96');
  await expect(page.locator('.stat-card').nth(1).locator('strong')).toHaveText('—');
  await expect(page.locator('.stat-card').nth(1).locator('span')).toContainText('(0/0)');
  await expect(page.locator('.stat-card').nth(2).locator('strong')).toHaveText('0');
  const rows = page.locator('.info-row strong');
  await expect(rows.nth(0)).toHaveText('0'); // Biliyorum
  await expect(rows.nth(1)).toHaveText('0'); // Doğrulanan
  await expect(rows.nth(2)).toHaveText('0'); // Tekrar listesi
  await expect(rows.nth(3)).toHaveText('1'); // Kaydedilen (yer imi)
});

test('Sıfırlama (Yer imlerimi de sil işaretli): tüm progress kayıtları silinir', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedRichState(page);
  await page.reload();
  await page.waitForSelector('.term-card');

  await openProgressView(page);
  await page.getByRole('button', { name: 'İlerlemeyi sıfırla' }).click();
  const dialog = page.locator('dialog.reset-sheet[open]');
  await dialog.getByLabel('Yer imlerimi de sil').check();

  await Promise.all([
    page.waitForEvent('load'),
    dialog.getByRole('button', { name: 'Sıfırla' }).click(),
  ]);
  await page.waitForSelector('.term-card');

  const snap = await readDbSnapshot(page);
  expect(snap.progress).toEqual([]);
  expect(snap.stats?.xp).toBe(0);
  expect(snap.session?.swipeHintSeen).toBe(true);

  await openProgressView(page);
  await expect(page.locator('.info-row strong').nth(3)).toHaveText('0');
  await expect(page.locator('.stat-card').nth(0).locator('strong')).toHaveText('0 / 96');
});

test('Sıfırlama hatasında sayfa yenilenmez ve pencere içinde hata bildirilir', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.waitForSelector('.term-card');
  await seedRichState(page);
  await page.reload();
  await page.waitForSelector('.term-card');

  await openProgressView(page);
  await page.getByRole('button', { name: 'İlerlemeyi sıfırla' }).click();
  const dialog = page.locator('dialog.reset-sheet[open]');
  await expect(dialog).toBeVisible();

  await page.evaluate(() => {
    (window as unknown as { __noReload?: number }).__noReload = 1;
    const origTx = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (
      storeNames: string | Iterable<string>,
      mode?: IDBTransactionMode,
      options?: IDBTransactionOptions
    ) {
      const tx = origTx.call(this, storeNames, mode, options);
      if (mode === 'readwrite') {
        queueMicrotask(() => {
          try {
            tx.abort();
          } catch {
            // zaten bitmişse yoksay
          }
        });
      }
      return tx;
    };
  });

  await dialog.getByRole('button', { name: 'Sıfırla' }).click();
  const alertBox = dialog.locator('[role="alert"]');
  await expect(alertBox).toBeVisible();
  await expect(alertBox).toContainText('sıfırlanamadı');
  expect(await page.evaluate(() => (window as unknown as { __noReload?: number }).__noReload)).toBe(1);
});

test('İki sekme açıkken birinde sıfırlanınca diğer sekme yenilenir ve eski veri geri gelmez', async ({
  context,
}) => {
  const page1 = await context.newPage();
  const page2 = await context.newPage();

  await page1.goto('/');
  await page2.goto('/');
  await expect(page1.locator('.term-card')).toBeVisible();
  await expect(page2.locator('.term-card')).toBeVisible();

  // Sekme 1: 2 kart değerlendir (Uyumlama Biliyorum, Harf Döşemesi Tekrar et)
  await page1.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page1.waitForTimeout(450);
  await page1.getByRole('button', { name: 'Tekrar et', exact: true }).click();
  await page1.waitForTimeout(550);

  // Sekme 2'nin senkronize eski veriyi gördüğünü doğrula
  await page2.locator('nav.bottom-nav button').nth(2).click();
  await page2.waitForSelector('.daily-goal-card');
  await expect(page2.locator('.stat-card').nth(0).locator('strong')).toHaveText('2 / 96');
  await expect(page2.locator('.daily-goal-top strong')).toHaveText('2 / 5');

  // Sekme 1'de Çetele'den tüm verileri sıfırla -> her iki sekme de otomatik yenilenmeli
  await openProgressView(page1);
  await page1.getByRole('button', { name: 'İlerlemeyi sıfırla' }).click();
  const dialog = page1.locator('dialog.reset-sheet[open]');
  await dialog.getByLabel('Yer imlerimi de sil').check();

  await Promise.all([
    page1.waitForEvent('load'),
    page2.waitForEvent('load'),
    dialog.getByRole('button', { name: 'Sıfırla' }).click(),
  ]);

  await expect(page1.locator('.term-card')).toBeVisible();
  await expect(page2.locator('.term-card')).toBeVisible();

  // Yenilenen Sekme 2'de 1 kart değerlendir (Uyumlama Biliyorum)
  await page2.getByRole('button', { name: 'Biliyorum', exact: true }).click();
  await page2.waitForTimeout(550);

  // Her iki sekmede yalnızca bu yeni kart görünmeli (eski veriler geri gelmemeli)
  for (const p of [page1, page2]) {
    await p.locator('nav.bottom-nav button').nth(2).click();
    await p.waitForSelector('.daily-goal-card');
    await p.waitForTimeout(300);
    await expect(p.locator('.stat-card').nth(0).locator('strong')).toHaveText('1 / 96');
    await expect(p.locator('.daily-goal-top strong')).toHaveText('1 / 5');
    await expect(p.locator('.info-row strong').nth(2)).toHaveText('0'); // Tekrar listesi
    const snap = await readDbSnapshot(p);
    expect(snap.stats?.xp).toBe(10);
    expect(snap.progress).toHaveLength(1);
    expect(snap.progress[0].termId).toBe('uyumlama');
  }

  await page1.close();
  await page2.close();
});

test('320x568, 375x667, 390x844 ve 844x390 ekranlarında onay penceresi taşmaz ve axe temizdir', async ({
  page,
}) => {
  const viewports = [
    { name: '320x568', width: 320, height: 568, runAxe: true },
    { name: '375x667', width: 375, height: 667, runAxe: false },
    { name: '390x844', width: 390, height: 844, runAxe: true },
    { name: '844x390', width: 844, height: 390, runAxe: false },
  ];

  await page.goto('/');
  await page.waitForSelector('.term-card');

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await openProgressView(page);

    const trigger = page.getByRole('button', { name: 'İlerlemeyi sıfırla' });
    await expect(trigger, `${vp.name} sıfırla düğmesi görünür`).toBeVisible();
    await trigger.click();

    const dialog = page.locator('dialog.reset-sheet[open]');
    await expect(dialog).toBeVisible();
    await page.waitForTimeout(420);

    const metrics = await page.evaluate(() => {
      const dlg = document.querySelector('dialog.reset-sheet') as HTMLElement;
      const dr = dlg.getBoundingClientRect();
      const cancel = dlg.querySelector('.reset-cancel-btn') as HTMLElement;
      const confirm = dlg.querySelector('.reset-confirm-btn') as HTMLElement;
      const cr = cancel.getBoundingClientRect();
      const fr = confirm.getBoundingClientRect();
      return {
        dialogHorizOverflow: dlg.scrollWidth > dlg.clientWidth + 1,
        dialogVertOverflow: dlg.scrollHeight > dlg.clientHeight + 1,
        fitsViewport:
          dr.left >= -1 &&
          dr.right <= window.innerWidth + 1 &&
          dr.top >= -1 &&
          dr.bottom <= window.innerHeight + 1,
        buttonsOverlap:
          cr.left < fr.right && cr.right > fr.left && cr.top < fr.bottom && cr.bottom > fr.top,
        docOverflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      };
    });

    expect(metrics.dialogHorizOverflow, `${vp.name} yatay dialog taşması`).toBe(false);
    expect(metrics.dialogVertOverflow, `${vp.name} dikey dialog taşması`).toBe(false);
    expect(metrics.fitsViewport, `${vp.name} dialog ekran içinde olmalı`).toBe(true);
    expect(metrics.buttonsOverlap, `${vp.name} düğmeler çakışmamalı`).toBe(false);
    expect(metrics.docOverflow, `${vp.name} sayfa yatay taşması`).toBe(false);

    if (vp.runAxe) {
      const axe = await new AxeBuilder({ page }).analyze();
      expect(axe.violations, `${vp.name} onay penceresi axe`).toEqual([]);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).not.toBeVisible();
  }
});
