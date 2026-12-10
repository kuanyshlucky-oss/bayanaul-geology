// Адаптивность: типичные размеры телефонов (в т.ч. самый узкий 320 px и альбомная ориентация).
import { test, expect } from '@playwright/test';
import { openLive, loginAs } from './live.mjs';

const SIZES = [[320, 568], [360, 740], [390, 844], [414, 896], [667, 375]];
const SECTIONS = ['', 'services', 'works', 'equipment', 'team', 'awards', 'news', 'request', 'cabinet'];

const overflow = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
// кнопки и ссылки на сенсорном экране не меньше 40 px (рекомендация 44); маркер карты 34×46 исключён сознательно
const smallTargets = () => {
  const out = [];
  for (const e of document.querySelectorAll('a,button,input:not([type=checkbox]):not([type=radio]),select,textarea,[role=button]')) {
    const r = e.getBoundingClientRect(), s = getComputedStyle(e);
    if (!r.width || !r.height || s.visibility === 'hidden' || e.closest('[hidden],.off,.leaflet-marker-icon,.leaflet-control-attribution,svg')) continue;
    if (e.tagName === 'A' && s.display === 'inline') continue; // ссылки внутри абзацев
    if (e.classList.contains('leaflet-marker-icon')) continue;
    if (r.height < 40 || r.width < 40) out.push((e.id ? '#' + e.id : e.tagName + '.' + e.className) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height));
  }
  return out;
};

for (const [w, h] of SIZES) {
  test.describe(`телефон ${w}×${h}`, () => {
    test.use({ viewport: { width: w, height: h }, hasTouch: true, isMobile: w < 700 });

    test('ни один раздел не шире экрана, кнопки достаточно крупные', async ({ page }) => {
      await openLive(page, '');
      await page.waitForSelector('#cards .card', { state: 'attached' });
      for (const s of SECTIONS) {
        await page.evaluate((x) => { location.hash = x; }, s);
        await page.waitForTimeout(150);
        expect(await page.evaluate(overflow), `#${s || 'home'} шире экрана`).toBeLessThanOrEqual(1);
        expect(await page.evaluate(smallTargets), `#${s || 'home'}: мелкие цели нажатия`).toEqual([]);
      }
    });

    test('кабинет и админка: нет переполнения, вкладки не обрезаны и не перекрыты', async ({ page }) => {
      await openLive(page, 'cabinet');
      await loginAs(page, 'admin@x.kz');
      await page.waitForSelector('.wktabs button');
      expect(await page.evaluate(overflow), 'документы').toBeLessThanOrEqual(1);
      expect(await page.evaluate(smallTargets), 'документы: мелкие цели').toEqual([]);
      if (w < 560) { // вкладки и кнопка темы не должны перекрываться
        const tabs = await page.locator('.wktabs button').evaluateAll((bs) => bs.map((b) => { const r = b.getBoundingClientRect(); return [r.left, r.right]; }));
        for (const [l, r] of tabs) { expect(l).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(w); }
        const dk = await page.locator('#c-dark').boundingBox(), tb = await page.locator('.wktabs').boundingBox();
        expect(dk.y + dk.height <= tb.y + 1 || dk.x + dk.width <= tb.x + 1, 'кнопка «Тёмный фон» наезжает на вкладки').toBe(true);
      }
      await page.locator('.wktabs button', { hasText: 'Сотрудники' }).click();
      await page.waitForSelector('#a-rows');
      await page.waitForTimeout(400);
      expect(await page.evaluate(overflow), 'админка').toBeLessThanOrEqual(1);
      expect(await page.evaluate(smallTargets), 'админка: мелкие цели').toEqual([]);
    });
  });
}
