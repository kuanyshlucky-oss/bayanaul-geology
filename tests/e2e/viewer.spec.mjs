// Окно просмотра документа в кабинете (демо-режим, тестовые файлы из media/demo).
import { test, expect } from '@playwright/test';

async function openCabinetDemo(page) {
  const problems = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.route(/\/js\/config\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.BG_CONFIG={};' })); // без Supabase = демо
  await page.addInitScript(() => {
    localStorage.setItem('bg_demo_user', JSON.stringify({ id: 'demo', email: 'a@b.kz' }));
    localStorage.setItem('bg_demo_profile', JSON.stringify({ full_name: 'Тест', phone: '' }));
    localStorage.setItem('bg_cookies_ok', '1');
  });
  page.on('pageerror', (e) => problems.push('JS: ' + e.message));
  await page.goto('/#cabinet');
  await page.waitForSelector('#d-list .ditem');
  return problems;
}
const viewport = (page) => page.evaluate(() => document.querySelector('meta[name=viewport]').getAttribute('content'));

test('просмотр документа: пока окно открыто, страницу можно отдалить (minimum-scale), после закрытия настройка возвращается', async ({ page }) => {
  const problems = await openCabinetDemo(page);
  const before = await viewport(page);
  expect(before).not.toMatch(/minimum-scale/);
  await page.locator('#d-list .ditem button[data-act="view"]').first().click();
  await expect(page.locator('.dvw')).toBeVisible();
  const during = await viewport(page);
  expect(during).toMatch(/minimum-scale=0\.3/);
  expect(during).toMatch(/width=device-width/);
  await page.locator('#dv-x').click();
  await expect(page.locator('.dvw')).toHaveCount(0);
  expect(await viewport(page)).toBe(before);
  expect(problems).toEqual([]);
});

test('просмотр документа: повторное открытие и закрытие по Escape не накапливают настройки масштаба', async ({ page }) => {
  await openCabinetDemo(page);
  const before = await viewport(page);
  for (let i = 0; i < 3; i++) {
    await page.locator('#d-list .ditem button[data-act="view"]').first().click();
    await expect(page.locator('.dvw')).toBeVisible();
    expect((await viewport(page)).match(/minimum-scale/g).length, 'настройка дублируется').toBe(1);
    await page.keyboard.press('Escape');
    await expect(page.locator('.dvw')).toHaveCount(0);
  }
  expect(await viewport(page)).toBe(before);
});

test('просмотр документа: щипок разрешён (touch-action), страница под окном на сенсорных экранах не заблокирована', async ({ page }) => {
  await openCabinetDemo(page);
  await page.locator('#d-list .ditem button[data-act="view"]').first().click();
  await expect(page.locator('.dvw')).toBeVisible();
  const ta = await page.evaluate(() => ['.dvw', '.dvb'].map((s) => getComputedStyle(document.querySelector(s)).touchAction));
  for (const t of ta) expect(t).toMatch(/pinch-zoom|manipulation/); // manipulation = pan-x pan-y pinch-zoom
  const coarse = await page.evaluate(() => matchMedia('(pointer:coarse)').matches);
  const ov = await page.evaluate(() => getComputedStyle(document.body).overflow);
  if (coarse) expect(ov, 'на телефоне страница под окном заблокирована (залипание масштаба на iOS)').not.toBe('hidden');
  else expect(ov).toBe('hidden');
});

test('просмотр PDF: на сенсорном экране страницы рисуются (canvas), а не пустой iframe', async ({ page }) => {
  const problems = await openCabinetDemo(page);
  const coarse = await page.evaluate(() => matchMedia('(pointer:coarse)').matches);
  const pdfItem = page.locator('#d-list .ditem', { hasText: /\.pdf/i }).locator('button[data-act="view"]').first();
  if (!(await pdfItem.count())) test.skip(true, 'нет PDF в демо-списке');
  await pdfItem.click();
  await expect(page.locator('.dvw')).toBeVisible();
  if (coarse) {
    await expect(page.locator('.dvcan').first()).toBeVisible({ timeout: 15000 });
    await expect(page.locator('iframe.dvpdf')).toHaveCount(0);
    await expect.poll(() => page.locator('.dvcan').first().evaluate((c) => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) return true; return false; }), { message: 'страница пустая', timeout: 15000 }).toBe(true);
  } else {
    await expect(page.locator('iframe.dvpdf')).toHaveCount(1);
  }
  expect(problems).toEqual([]);
});

test('тёмная тема кабинета: кнопка переключает туда и обратно, кнопка меню и пункт «Личный кабинет» не белые', async ({ page }) => {
  await openCabinetDemo(page);
  const dark = () => page.evaluate(() => document.documentElement.classList.contains('cab-dark'));
  const bg = (sel) => page.evaluate((s) => getComputedStyle(document.querySelector(s)).backgroundColor, sel);
  expect(await dark()).toBe(false);
  await page.click('#c-dark');
  expect(await dark()).toBe(true);
  await expect(page.locator('#c-dark')).toContainText('Светлый');
  if (await page.locator('#menu').isVisible()) await expect.poll(() => bg('#menu'), { timeout: 3000 }).not.toBe('rgb(255, 255, 255)'); // цвет меняется плавно
  await page.click('#c-dark');
  expect(await dark()).toBe(false);
  await expect(page.locator('#c-dark')).toContainText('Тёмный');
  await page.reload(); await page.waitForSelector('#c-dark');
  expect(await dark()).toBe(false);
});
