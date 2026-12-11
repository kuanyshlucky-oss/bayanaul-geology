// Юзабилити кабинета после смены дизайна: поля видно, текст читается (контраст WCAG AA), флажки и кнопки крупные,
// надписи в списках не обрезаются. Проверяется в светлой и тёмной теме, на телефоне и на компьютере.
import { test, expect } from '@playwright/test';
import { openLive, loginAs } from './live.mjs';

async function demo(page) {
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.route(/\/js\/config\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.BG_CONFIG={};' }));
  await page.addInitScript(() => { localStorage.setItem('bg_cookies_ok', '1'); localStorage.setItem('bg_demo_user', JSON.stringify({ id: 'demo', email: 'a@b.kz' })); localStorage.setItem('bg_demo_profile', JSON.stringify({ full_name: 'Тест', phone: '' })); });
  await page.goto('/#cabinet');
  await page.waitForSelector('#d-list .ditem');
}
const setDark = async (page, on) => { await page.evaluate((on) => { document.documentElement.classList.toggle('cab-dark', on); }, on); await page.waitForTimeout(450); }; // переход цветов 0,2 с

/* ===== измерения в браузере ===== */
const MEASURE = () => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] === undefined ? 1 : p[3]]; };
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const l1 = lum(a), l2 = lum(b); return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05); };
  const over = (fg, bg) => [0, 1, 2].map((i) => Math.round(fg[i] * fg[3] + bg[i] * (1 - fg[3])));
  const bgOf = (el) => { let n = el.parentElement; while (n) { const c = parse(getComputedStyle(n).backgroundColor); if (c[3] >= 0.5) return c; n = n.parentElement; } return [255, 255, 255, 1]; };
  const visible = (el) => { const r = el.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return false; for (let n = el; n; n = n.parentElement) { const s = getComputedStyle(n); if (s.display === 'none' || s.visibility === 'hidden' || n.hidden) return false; } return true; };
  const label = (el) => (el.id ? '#' + el.id : el.tagName.toLowerCase() + (el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/)[0] : '')) + ' «' + (el.textContent || el.placeholder || '').trim().slice(0, 30) + '»';
  const root = document.querySelector('#cabinet') || document.body;
  const out = { fields: [], text: [], small: [], cut: [] };
  // 1) поля ввода должны отличаться от фона вокруг (цветом заливки или рамкой)
  root.querySelectorAll('input:not([type=checkbox]):not([type=radio]):not([type=hidden]):not([type=file]),select,textarea').forEach((el) => {
    if (!visible(el)) return;
    const s = getComputedStyle(el), bg = bgOf(el), fill = over(parse(s.backgroundColor), bg);
    const bw = parseFloat(s.borderTopWidth) || 0, bc = parse(s.borderTopColor), border = bw >= 1 && bc[3] > 0.05 ? over(bc, fill) : null;
    const r = Math.max(ratio(fill, bg), border ? ratio(border, bg) : 1);
    if (r < 1.04) out.fields.push(label(el) + ' контраст с фоном ' + r.toFixed(2));
  });
  // 2) контраст текста (WCAG AA: 4.5, для крупного 3)
  const seen = new Set();
  root.querySelectorAll('*').forEach((el) => {
    if (['SCRIPT', 'STYLE', 'OPTION', 'SVG', 'PATH', 'OPTGROUP'].includes(el.tagName.toUpperCase()) || el.closest('.sr,svg,[aria-hidden=true],[disabled]')) return;
    const own = [...el.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim()).map((n) => n.textContent.trim()).join(' ');
    if (!own || !visible(el)) return;
    const s = getComputedStyle(el); if (parseFloat(s.opacity) < 0.4) return;
    let bg = bgOf(el); const own_bg = parse(s.backgroundColor); if (own_bg[3] > 0) bg = over(own_bg, bg).concat(1);
    const fg = over(parse(s.color), bg), size = parseFloat(s.fontSize), bold = parseInt(s.fontWeight, 10) >= 700;
    const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5, r = ratio(fg, bg);
    const key = own.slice(0, 20) + el.tagName + s.color + bg.join();
    if (r < need && !seen.has(key)) { seen.add(key); out.text.push(label(el) + ' контраст ' + r.toFixed(2) + ' < ' + need); }
  });
  // 3) цели нажатия
  const coarse = matchMedia('(pointer:coarse)').matches;
  if (coarse) root.querySelectorAll('button,a[href],input[type=checkbox],input[type=radio],summary,select,[role=tab]').forEach((el) => {
    if (!visible(el) || el.closest('.sr')) return;
    const box = el.type === 'checkbox' || el.type === 'radio' ? (el.closest('label') || el).getBoundingClientRect() : el.getBoundingClientRect();
    if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') return; // ссылки в тексте
    if (box.height < 36 || box.width < 36) out.small.push(label(el) + ' ' + Math.round(box.width) + '×' + Math.round(box.height));
    if ((el.type === 'checkbox' || el.type === 'radio') && el.getBoundingClientRect().width < 20) out.small.push(label(el) + ' сам флажок ' + Math.round(el.getBoundingClientRect().width) + ' px');
  });
  // 4) надпись в выпадающем списке не должна обрезаться
  const cv = document.createElement('canvas').getContext('2d');
  root.querySelectorAll('select').forEach((el) => {
    if (!visible(el)) return; const s = getComputedStyle(el); cv.font = `${s.fontWeight} ${s.fontSize} ${s.fontFamily}`;
    const t = el.options[el.selectedIndex] ? el.options[el.selectedIndex].text : '', avail = el.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight);
    if (cv.measureText(t).width > avail + 1) out.cut.push(label(el) + ' «' + t + '» ' + Math.round(cv.measureText(t).width) + ' > ' + Math.round(avail));
  });
  return out;
};

async function check(page, where) {
  const m = await page.evaluate(MEASURE);
  const all = [...m.fields.map((x) => 'ПОЛЕ СЛИВАЕТСЯ С ФОНОМ: ' + x), ...m.text.map((x) => 'КОНТРАСТ: ' + x), ...m.small.map((x) => 'МЕЛКАЯ ЦЕЛЬ: ' + x), ...m.cut.map((x) => 'ОБРЕЗАНО: ' + x)];
  expect(all, where).toEqual([]);
}

for (const dark of [false, true]) {
  const th = dark ? 'тёмная тема' : 'светлая тема';
  test.describe(th, () => {
    test(`кабинет · документы, фильтры, форма загрузки [${th}]`, async ({ page }) => {
      await demo(page); await setDark(page, dark);
      await check(page, 'список документов');
      await page.getByRole('button', { name: 'Фильтры' }).click();
      await page.waitForTimeout(300); await check(page, 'открыты «Фильтры»');
      await page.getByRole('button', { name: 'Фильтры' }).click();
      await page.click('#d-upbtn'); await page.waitForTimeout(400);
      await check(page, 'форма загрузки');
    });
    test(`кабинет · вход, сотрудники [${th}]`, async ({ page }) => {
      const problems = await openLive(page, 'cabinet');
      await page.addInitScript(() => localStorage.setItem('bg_cookies_ok', '1'));
      await page.waitForSelector('#c-email'); await setDark(page, dark);
      await check(page, 'форма входа');
      await loginAs(page, 'admin@x.kz'); await page.waitForSelector('.wktabs button');
      await page.locator('.wktabs button', { hasText: 'Сотрудники' }).click(); await page.waitForSelector('#a-rows'); await page.waitForTimeout(400);
      await check(page, 'сотрудники');
      for (const [id, name] of [['add', 'Добавить'], ['log', 'Журнал'], ['store', 'Хранилище']]) { await page.locator('#at-' + id).click(); await page.waitForTimeout(300); await check(page, 'вкладка «' + name + '»'); }
      expect(problems).toEqual([]);
    });
  });
}

test.describe('вкладки «Сотрудников» на узких телефонах', () => {
  for (const w of [340, 360, 390]) {
    test(`${w} px: четыре вкладки видны целиком, без прокрутки; переключатели создания одной ширины`, async ({ page }) => {
      await page.setViewportSize({ width: w, height: 800 });
      await openLive(page, 'cabinet');
      await page.evaluate(() => localStorage.setItem('bg_cookies_ok', '1')); await page.reload(); await page.waitForSelector('#c-email');
      await loginAs(page, 'admin@x.kz'); await page.waitForSelector('.wktabs button');
      await page.locator('.wktabs button', { hasText: 'Сотрудники' }).click(); await page.waitForSelector('#a-rows');
      const t = await page.evaluate(() => { const bar = document.querySelector('.atabs'); return { sw: bar.scrollWidth, cw: bar.clientWidth, labels: [...bar.querySelectorAll('button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()) }; });
      expect(t.labels).toHaveLength(4);
      expect(t.sw, 'вкладки не помещаются: ' + t.labels.join(' | ')).toBeLessThanOrEqual(t.cw + 1);
      await page.locator('#at-add').click();
      const rw = await page.locator('.adm label:has(> input[type=radio])').evaluateAll((ls) => ls.map((l) => Math.round(l.getBoundingClientRect().width)));
      expect(rw).toHaveLength(2); expect(Math.abs(rw[0] - rw[1])).toBeLessThanOrEqual(1);
    });
  }
});
