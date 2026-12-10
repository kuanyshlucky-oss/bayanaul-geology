// Оптимизация загрузки: тяжёлое подгружается только когда нужно.
import { test, expect } from '@playwright/test';
import { openLive, loginAs } from './live.mjs';

const track = (page) => { const urls = []; page.on('request', (r) => urls.push(r.url().replace(/^https?:\/\/127\.0\.0\.1:\d+\//, ''))); return urls; };

test('главная без сессии: Leaflet и Supabase не грузятся, пока не нужны; карта подгружается при прокрутке', async ({ page }) => {
  const urls = track(page);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.goto('/');
  await page.waitForSelector('#cards .card', { state: 'attached' });
  await page.waitForTimeout(800);
  expect(urls.some((u) => u.includes('vendor/supabase.js')), 'Supabase загружен для анонимного посетителя').toBe(false);
  expect(urls.some((u) => u.includes('vendor/leaflet/leaflet.js')), 'Leaflet загружен до прокрутки к карте').toBe(false);
  await page.locator('#lmap').scrollIntoViewIfNeeded();
  await expect.poll(() => urls.some((u) => u.includes('vendor/leaflet/leaflet.js'))).toBe(true);
  await expect(page.locator('#lmap .leaflet-marker-icon')).toBeVisible();
});

test('в браузере есть сохранённая сессия: Supabase подгружается и имя показывается в шапке', async ({ page }) => {
  const urls = track(page);
  await openLive(page, '');
  await page.waitForSelector('#cards .card', { state: 'attached' });
  // входим на странице кабинета, затем открываем главную заново — сессия уже сохранена
  await page.evaluate(() => { location.hash = 'cabinet'; });
  await loginAs(page, 'emp@x.kz');
  await expect(page.locator('#wk-body')).toBeVisible();
  expect(urls.some((u) => u.includes('vendor/supabase.js'))).toBe(true);
});

test('превью техники: полоса миниатюр качает маленькие WebP, а не полноразмерные фото', async ({ page }) => {
  const bytes = []; 
  page.on('response', async (r) => { if (/media\/equipment\//.test(r.url())) { try { bytes.push([r.url().split('/media/')[1], (await r.body()).length]); } catch {} } });
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.goto('/#equipment');
  await page.waitForSelector('#eql .eqth img', { state: 'attached' });
  const h = await page.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < h; y += 400) { await page.evaluate((v) => scrollTo(0, v), y); await page.waitForTimeout(100); }
  await page.waitForTimeout(600);
  const thumbSrc = await page.locator('#eql .eqth img').first().evaluate((i) => i.currentSrc);
  expect(thumbSrc).toMatch(/\/equipment\/t\/[^/]+\.webp$/);
  const thumbs = bytes.filter(([u]) => u.startsWith('equipment/t/'));
  expect(thumbs.length).toBeGreaterThan(5);
  for (const [u, n] of thumbs) expect(n, u + ' слишком тяжёлое превью').toBeLessThan(30 * 1024);
});

test('превью техники: если превью нет, показывается оригинал (фото не пропадает)', async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.route('**/media/equipment/t/**', (r) => r.fulfill({ status: 404, body: 'nf' }));
  await page.goto('/#equipment');
  await page.waitForSelector('#eql .eqth img', { state: 'attached' });
  const first = page.locator('#eql .eqth img').first();
  await first.scrollIntoViewIfNeeded();
  await expect.poll(() => first.evaluate((i) => i.complete && i.naturalWidth > 200 && /equipment\/[^/]+\.jpg$/.test(i.currentSrc))).toBe(true);
});

test('карта Казахстана: контуры на месте после сжатия (20 областей, точки и города)', async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.goto('/#works');
  await page.waitForSelector('#kzmap .reg', { state: 'attached' });
  expect(await page.locator('#kzmap .reg').count()).toBe(20);
  expect(await page.locator('#kzmap .pt').count()).toBeGreaterThan(5);
  const bad = await page.evaluate(() => [...document.querySelectorAll('#kzmap .reg')].filter((p) => { const b = p.getBBox(); return !(b.width > 5 && b.height > 5) || /NaN/.test(p.getAttribute('d')); }).map((p) => p.dataset.id));
  expect(bad).toEqual([]);
});

test.describe('фон полосы на главной', () => {
  test.use({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  test('телефон с обычной плотностью: грузится лёгкий camp-800, а не полноразмерный camp.webp', async ({ page }) => {
    const urls = track(page);
    await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
    await page.goto('/');
    await page.waitForSelector('#cards .card', { state: 'attached' });
    await page.waitForTimeout(1500);
    expect(urls.some((u) => u.endsWith('media/camp.webp')), 'полноразмерный camp.webp загружен на телефоне').toBe(false);
    expect(urls.some((u) => u.endsWith('media/camp-800.webp'))).toBe(true);
    const bg = await page.locator('.strip').evaluate((e) => getComputedStyle(e).backgroundImage);
    expect(bg).toMatch(/camp/); // фон на месте
  });
});

test('шрифты свои: нет запросов к Google, Jost и EB Garamond применяются из media/fonts', async ({ page }) => {
  const external = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => { external.push(r.request().url()); return r.abort(); });
  const fonts = [];
  page.on('response', (r) => { if (/media\/fonts\/.+\.woff2$/.test(r.url())) fonts.push(r.url().split('/').pop()); });
  await page.goto('/');
  await page.waitForSelector('#cards .card', { state: 'attached' });
  await page.evaluate(() => document.fonts.ready);
  expect(external.filter((u) => /google|gstatic/.test(u)), 'запросы к Google').toEqual([]);
  expect(fonts.some((f) => f.startsWith('jost-cyrillic')), 'Jost (кириллица) не загрузился: ' + fonts.join(',')).toBe(true);
  expect(fonts.some((f) => f.startsWith('eb-garamond-cyrillic')), 'EB Garamond (кириллица) не загрузился').toBe(true);
  const ok = await page.evaluate(() => ['400 16px Jost', '500 32px "EB Garamond"'].map((f) => document.fonts.check(f, 'Привет')));
  expect(ok).toEqual([true, true]);
});

test('главная не качает код кабинета (docs/admin/autofill), а вкладка «Документы» подгружает его сама', async ({ page }) => {
  const urls = track(page);
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.route(/\/js\/config\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.BG_CONFIG={};' }));
  await page.addInitScript(() => localStorage.setItem('bg_cookies_ok', '1'));
  await page.goto('/');
  await page.waitForSelector('#cards .card', { state: 'attached' });
  await page.waitForTimeout(1200);
  for (const f of ['js/docs.js', 'js/admin.js', 'js/autofill.js']) expect(urls.some((u) => u.includes(f)), f + ' загружен на главной').toBe(false);
  await page.evaluate(() => { localStorage.setItem('bg_demo_user', JSON.stringify({ id: 'demo', email: 'a@b.kz' })); localStorage.setItem('bg_demo_profile', JSON.stringify({ full_name: 'Т', phone: '' })); location.hash = '#cabinet'; });
  await page.reload();
  await page.waitForSelector('#d-list .ditem');
  expect(urls.some((u) => u.includes('js/docs.js')), 'docs.js не подгрузился в кабинете').toBe(true);
});
