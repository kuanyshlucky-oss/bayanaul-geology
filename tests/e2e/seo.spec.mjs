import { test, expect } from '@playwright/test';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (f) => readFileSync(join(ROOT, f), 'utf8');

test('robots.txt и sitemap.xml: на месте, карта сайта указана и корректна', async () => {
  const robots = read('robots.txt');
  expect(robots).toMatch(/User-agent: \*/);
  expect(robots).toMatch(/^Sitemap: https:\/\/\S+\/sitemap\.xml$/m);
  const sm = read('sitemap.xml');
  expect(sm).toContain('<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">');
  const locs = [...sm.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
  expect(locs.length).toBeGreaterThan(0);
  for (const l of locs) expect(l).toMatch(/^https:\/\//);
  // адрес карты в robots.txt совпадает с адресом сайта из sitemap
  expect(robots).toContain(locs[0] + 'sitemap.xml');
});

test('макет mockup.html не публикуется', async () => {
  expect(existsSync(join(ROOT, 'mockup.html'))).toBe(false);
});

test('404.html: страница открывается без ошибок и CSP, ссылка «На главную» ведёт на главную', async ({ page }) => {
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  await page.goto('/404.html');
  await expect(page.locator('h1')).toHaveText('Такой страницы нет');
  await expect(page.locator('#home')).toHaveAttribute('href', '/');
  const over = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(over).toBeLessThanOrEqual(1);
  expect(problems).toEqual([]);
});

test('404.html на github.io/проект/…: ссылка ведёт в корень проекта, а не на корень домена', async ({ page }) => {
  const html = read('404.html');
  await page.route('https://kuanyshlucky-oss.github.io/**', (r) => r.fulfill({ status: 404, contentType: 'text/html; charset=utf-8', body: html }));
  await page.goto('https://kuanyshlucky-oss.github.io/bayanaul-geology/нет/такой/страницы');
  await expect(page.locator('#home')).toHaveAttribute('href', '/bayanaul-geology/');
});
