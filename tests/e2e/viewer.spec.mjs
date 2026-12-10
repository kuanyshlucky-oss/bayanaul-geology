// Окно просмотра документа в кабинете (демо-режим, тестовые файлы из media/demo).
import { test, expect } from '@playwright/test';

async function openCabinetDemo(page) {
  const problems = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.route('**/js/config.js', (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.BG_CONFIG={};' })); // без Supabase = демо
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
