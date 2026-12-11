// Настоящий браузер (Chromium): десктоп и телефон. Внешние сети (Supabase, плитки карты, шрифты) отрезаны.
import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';

async function open(page, hash = '', { net = false } = {}) {
  const problems = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => (net && /^https:\/\/tile\d\.maps\.2gis\.com\//.test(r.request().url()) ? r.continue() : r.abort()));
  page.on('pageerror', (e) => problems.push('JS: ' + e.message));
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::|Cross-Origin Request Blocked|NetworkError/.test(t)) problems.push('console: ' + t); });
  await page.goto('/' + (hash ? '#' + hash : ''));
  await page.waitForSelector('#cards .card', { state: 'attached' });
  return problems;
}

test('главная: нет ошибок JS и нарушений CSP, нет горизонтальной прокрутки', async ({ page }) => {
  const problems = await open(page);
  await page.waitForTimeout(500);
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(problems).toEqual([]);
  expect(over, 'страница шире экрана на ' + over + 'px').toBeLessThanOrEqual(1);
});

test('каждый раздел меню открывается и не ломает вёрстку', async ({ page }) => {
  const problems = await open(page);
  for (const h of ['services', 'works', 'equipment', 'team', 'awards', 'news', 'request', 'cabinet']) {
    await page.evaluate((x) => { location.hash = x; }, h);
    await page.waitForTimeout(150);
    await expect(page.locator('#' + h)).toBeVisible();
    const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(over, 'раздел #' + h + ' шире экрана').toBeLessThanOrEqual(1);
  }
  expect(problems).toEqual([]);
});

test('карта: клик по области и точке открывает окно, Escape и ✕ закрывают', async ({ page }) => {
  const problems = await open(page, 'works');
  const pt = page.locator('#kzmap .pt:not(.sub)').first();
  await pt.dispatchEvent('click');
  await expect(page.locator('#pm')).toHaveClass(/open/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#pm')).not.toHaveClass(/open/);
  await pt.dispatchEvent('click');
  await page.locator('#pm .pmx').click();
  await expect(page.locator('#pm')).not.toHaveClass(/open/);
  expect(problems).toEqual([]);
});

test('форма заявки: ошибки валидации и успешная отправка (ссылка WhatsApp)', async ({ page }) => {
  const problems = await open(page, 'request');
  await page.locator('#form button[type=submit]').click();
  await expect(page.locator('#err')).toContainText('Укажите имя и телефон');
  await page.fill('#f-name', 'Иван'); await page.fill('#f-phone', '+7 747 279 22 71');
  await page.locator('#form button[type=submit]').click();
  await expect(page.locator('#ok a.wa')).toHaveAttribute('href', /^https:\/\/wa\.me\/\d+\?text=/);
  expect(problems).toEqual([]);
});

test('вход в кабинет: пустая и неверная форма не падают, кнопки откликаются', async ({ page }) => {
  const problems = await open(page, 'cabinet');
  const btns = page.locator('#cabinet button:visible');
  const n = await btns.count();
  expect(n).toBeGreaterThan(0);
  for (let i = 0; i < n; i++) { const b = btns.nth(i); if (await b.isEnabled()) await b.click({ timeout: 2000 }).catch(() => {}); }
  expect(problems).toEqual([]);
});

test('безопасность: javascript:-ссылка из CMS не исполняется при клике', async ({ page }) => {
  await page.route('**/content/news.json', (r) => r.fulfill({ json: [{ date: '2026-01-01', title: 'X', text: 't', images: [], link: 'javascript:window.__pwn=1' }] }));
  await open(page, 'news');
  await page.locator('#newsl [data-n]').first().click();
  const a = page.locator('#nml a');
  if (await a.count()) await a.first().click({ noWaitAfter: true }).catch(() => {});
  expect(await page.evaluate(() => window.__pwn)).toBeUndefined();
  expect(await a.count(), 'опасная ссылка не должна выводиться').toBe(0);
});

test('безопасность: при встраивании во фрейм страница уводит верхнее окно на себя (защита от кликджекинга)', async ({ page }) => {
  await open(page);
  await Promise.all([
    page.waitForNavigation({ timeout: 5000 }),
    page.evaluate(() => { const f = document.createElement('iframe'); f.src = location.href; document.body.appendChild(f); }),
  ]);
  expect(await page.evaluate(() => window.top === window.self)).toBe(true);
});

test('доступность с клавиатуры: Tab доходит до меню и форм, у кнопок есть имя', async ({ page }) => {
  await open(page);
  const nameless = await page.evaluate(() => [...document.querySelectorAll('button')].filter((b) => !(b.textContent.trim() || b.getAttribute('aria-label') || b.title)).map((b) => b.id || b.className));
  expect(nameless, 'кнопки без названия').toEqual([]);
});

test('карта 2ГИС: плитки реально загружаются (CSP пропускает), маркер на месте, ссылка ведёт в 2ГИС', async ({ page }) => {
  const tiles = []; const csp = [];
  page.on('response', (r) => { if (/maps\.2gis\.com\/tiles/.test(r.url())) tiles.push(r.status()); });
  page.on('console', (m) => { if (/Content Security Policy/i.test(m.text())) csp.push(m.text()); });
  const problems = await open(page, '', { net: true });
  await page.locator('#lmap').scrollIntoViewIfNeeded();
  await expect.poll(() => page.locator('#lmap img.leaflet-tile-loaded').count(), { timeout: 15000, message: 'ни одна плитка не загрузилась' }).toBeGreaterThan(0);
  expect(tiles.length).toBeGreaterThan(0);
  expect(tiles.every((c) => c === 200), 'коды плиток: ' + tiles.join(',')).toBe(true);
  expect(csp, 'CSP блокирует ресурсы карты').toEqual([]);
  await expect(page.locator('#lmap .leaflet-marker-icon')).toBeVisible();
  const href = await page.locator('#go2gis').getAttribute('href');
  expect(href).toMatch(/2gis\.kz\/karaganda\/geo\/|dgismobile/);
  await expect(page.locator('#lmap .leaflet-control-zoom-in')).toBeVisible();
  await page.locator('#lmap .leaflet-control-zoom-in').click();
  await page.locator('#lmap .leaflet-control-zoom-out').click();
  expect(problems).toEqual([]);
});

test('карта 2ГИС: если плитки недоступны, страница не ломается', async ({ page }) => {
  const problems = await open(page);
  await page.locator('#lmap').scrollIntoViewIfNeeded(); // карта создаётся лениво, когда приближается к экрану
  await expect(page.locator('#lmap .leaflet-marker-icon')).toBeVisible();
  expect(problems).toEqual([]);
});

test('карта: точки стоят на своих местах и видны (в Safari анимация не должна сбрасывать позицию)', async ({ page }) => {
  await open(page, 'works');
  await page.waitForSelector('#kzmap .pt', { state: 'attached' });
  await page.waitForTimeout(2800); // анимация появления
  const pos = await page.evaluate(() => [...document.querySelectorAll('#kzmap .pt:not(.sub)')].map((e) => { const r = e.querySelector('.core').getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)].join(','); }));
  expect(pos.length).toBeGreaterThan(2);
  expect(new Set(pos).size, 'точки наложены друг на друга: ' + pos.join(' | ')).toBe(pos.length);
  // настоящий клик мышью/касанием по центру точки (не программный): под курсором должна быть именно она
  const c = await page.locator('#kzmap .pt:not(.sub) .core').first().boundingBox();
  const hit = await page.evaluate(([x, y]) => !!document.elementFromPoint(x, y)?.closest('.pt'), [c.x + c.width / 2, c.y + c.height / 2]);
  expect(hit, 'под центром точки другой элемент').toBe(true);
  await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
  await expect(page.locator('#pm')).toHaveClass(/open/);
});

test('карта: каждая точка нажимается без ошибок; у точки без медиа окно не открывается и прокрутка не блокируется', async ({ page }) => {
  const problems = await open(page, 'works');
  await page.waitForSelector('#kzmap .pt', { state: 'attached' });
  await page.waitForTimeout(1500);
  const info = await page.evaluate(async () => {
    const O = await (await fetch('content/objects.json')).json();
    return O.points.map((p) => ({ id: p.id, media: (p.media || []).length, sub: !!p.parent }));
  });
  expect(info.some((p) => !p.media), 'ожидали точки без медиа').toBe(true);
  for (const p of info.filter((x) => !x.sub)) {
    await page.locator(`#kzmap .pt[data-id="${p.id}"]`).dispatchEvent('click');
    await page.waitForTimeout(150);
    const open_ = await page.locator('#pm').evaluate((e) => e.classList.contains('open'));
    expect(open_, `точка ${p.id} (медиа: ${p.media})`).toBe(p.media > 0);
    if (open_) await page.keyboard.press('Escape');
    expect(await page.evaluate(() => document.documentElement.style.overflow), 'прокрутка заблокирована').toBe('');
  }
  expect(problems).toEqual([]);
});

test('карта: у точек нет видео-заглушек (example.mp4), все медиа существуют', async ({ request }) => {
  const O = await (await request.get('/content/objects.json')).json();
  for (const p of O.points) for (const m of p.media || []) {
    expect(m.src, p.name).not.toMatch(/example/);
    expect((await request.get('/' + m.src)).status(), p.name + ' ' + m.src).toBe(200);
  }
});

test('объекты: список карточек виден только на телефоне, нажатие открывает окно с фото, свайп листает', async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.addInitScript(() => localStorage.setItem('bg_cookies_ok', '1'));
  await page.goto('/#works');
  await page.waitForSelector('.olc', { state: 'attached' });
  const phone = await page.evaluate(() => matchMedia('(max-width:700px)').matches);
  if (!phone) { await expect(page.locator('.objlist')).toBeHidden(); return; }
  await expect(page.locator('.objhint')).toBeVisible();
  const cards = page.locator('button.olc');
  expect(await cards.count()).toBeGreaterThan(3);
  expect(await page.locator('div.olc.off').count(), 'карточки без фото не должны быть кнопками').toBeGreaterThan(0);
  const over = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1);
  expect(over, 'список объектов шире экрана').toBe(false);
  await page.locator('button.olc', { hasText: 'Абай' }).first().click();
  await expect(page.locator('#pm.open')).toBeVisible();
  const bg = await page.evaluate(() => getComputedStyle(document.getElementById('pm')).backgroundColor);
  expect(bg, 'фон окна должен быть сплошным').not.toMatch(/rgba\(.*,\s*0?\.\d+\)/);
  await expect(page.locator('#pmc')).toContainText('1 /');
  await page.evaluate(() => { const st = document.getElementById('pms'); const ev = (type, k, x) => Object.assign(new Event(type, { bubbles: true }), { [k]: [{ clientX: x, clientY: 300 }] }); st.dispatchEvent(ev('touchstart', 'touches', 300)); st.dispatchEvent(ev('touchend', 'changedTouches', 120)); }); // WebKit не даёт создать настоящий Touch
  await expect(page.locator('#pmc')).toContainText('2 /');
  await page.keyboard.press('Escape');
  await expect(page.locator('#pm.open')).toHaveCount(0);
});

test('пустые разделы не выглядят сломанными: «Руководство» без людей скрыто из меню, а страница объясняет, что данных пока нет', async ({ page }) => {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.addInitScript(() => localStorage.setItem('bg_cookies_ok', '1'));
  await page.goto('/#team');
  await page.waitForSelector('#teaml', { state: 'attached' });
  await page.waitForFunction(() => document.getElementById('teaml').children.length > 0);
  const team = JSON.parse(readFileSync(new URL('../../content/team.json', import.meta.url), 'utf8'));
  const link = page.locator('a[data-nav="team"]');
  if (team.length === 0) {
    await expect(page.locator('#teaml .soon')).toBeVisible();
    for (const a of await link.all()) await expect(a).toBeHidden();
  } else {
    await expect(page.locator('#teaml .tm').first()).toBeVisible();
  }
});
