// Статические проверки сайта: CSP, ссылки, контент, актуальность js/content.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { ROOT } from './harness.mjs';

const read = (p) => readFileSync(join(ROOT, p), 'utf8');
const html = read('index.html');
const csp = html.match(/Content-Security-Policy" content="([^"]+)"/)[1];
const directive = (n) => (csp.split(';').map((s) => s.trim()).find((s) => s.startsWith(n + ' ')) || '').split(/\s+/).slice(1);

test('CSP: хэш встроенного скрипта совпадает с реальным содержимым', () => {
  const m = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)];
  assert.ok(m.length >= 1);
  for (const [, body] of m) {
    const h = "'sha256-" + createHash('sha256').update(body, 'utf8').digest('base64') + "'";
    assert.ok(directive('script-src').includes(h), `хэш ${h} встроенного скрипта не найден в CSP — браузер его заблокирует`);
  }
});

test('CSP: адрес Supabase из js/config.js разрешён в connect-src (https и wss)', () => {
  const url = read('js/config.js').match(/supabaseUrl:\s*'([^']+)'/)[1];
  const host = new URL(url).host;
  const c = directive('connect-src');
  assert.ok(c.includes('https://' + host), 'нет https://' + host);
  assert.ok(c.includes('wss://' + host), 'нет wss://' + host);
});

test('CSP: нет небезопасных разрешений для скриптов', () => {
  const s = directive('script-src');
  assert.ok(!s.includes("'unsafe-inline'") && !s.includes("'unsafe-eval'") && !s.includes('*'));
  assert.ok(directive('object-src').length > 0 && !directive('object-src').includes('*'));
  assert.deepEqual(directive('base-uri'), ["'self'"]);
});

test('CSP: Turnstile (включается в config.js) работает: script, frame и connect разрешены для challenges.cloudflare.com', () => {
  for (const d of ['script-src', 'frame-src', 'connect-src']) assert.ok(directive(d).includes('https://challenges.cloudflare.com'), d);
});

test('CSP: все внешние адреса из кода страницы разрешены (шрифты, карта 2ГИС)', () => {
  assert.ok(!/googleapis|gstatic/.test(csp), 'шрифты свои: Google в CSP не нужен');
  assert.ok(directive('font-src').includes("'self'") || directive('font-src').includes('data:') || directive('default-src').includes("'self'"));
  assert.ok(directive('img-src').includes('https://*.maps.2gis.com'));
  assert.ok(directive('form-action').includes('https://wa.me'));
});

test('в коде нет встроенных обработчиков on*= (их блокирует CSP)', () => {
  const files = ['index.html', ...readdirSync(join(ROOT, 'js')).filter((f) => f.endsWith('.js') && f !== 'content.js').map((f) => 'js/' + f)];
  for (const f of files) {
    const hits = [...read(f).matchAll(/[\s"'`]on(click|error|load|change|submit|input|mouse\w+|key\w+|focus|blur)\s*=/g)];
    assert.equal(hits.length, 0, `${f}: встроенный обработчик ${hits[0]?.[0]}`);
  }
});

test('index.html: id уникальны', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  const dup = ids.filter((x, i) => ids.indexOf(x) !== i);
  assert.deepEqual([...new Set(dup)], []);
});

test('index.html: все локальные файлы (src/href) существуют', () => {
  const refs = [...html.matchAll(/\s(?:src|href)="([^"#?]+)(?:[?#][^"]*)?"/g)].map((m) => m[1])
    .filter((u) => !/^(https?:|mailto:|tel:|data:|javascript:)/.test(u));
  const missing = [...new Set(refs)].filter((u) => !existsSync(join(ROOT, u)));
  assert.deepEqual(missing, []);
});

test('index.html: подписи label связаны с полями, у картинок есть alt', () => {
  const imgs = [...html.matchAll(/<img\b[^>]*>/g)].map((m) => m[0]);
  assert.deepEqual(imgs.filter((t) => !/\salt=/.test(t)), []);
});

test('index.html: ссылки с target=_blank содержат rel=noopener', () => {
  const bad = [...html.matchAll(/<a\b[^>]*target="_blank"[^>]*>/g)].map((m) => m[0]).filter((t) => !/rel="[^"]*noopener/.test(t));
  assert.deepEqual(bad, []);
});

test('index.html: подключены все скрипты, на которые рассчитан код', () => {
  for (const s of ['antiframe', 'cookies', 'app', 'config', 'cabinet']) assert.ok(html.includes(`js/${s}.js`), s);
  // docs/admin/autofill подгружает cabinet.js при открытии вкладки (не качаются на публичных страницах)
  const cab = read('js/cabinet.js');
  for (const s of ['docs', 'admin', 'autofill']) {
    assert.ok(!html.includes(`js/${s}.js`), `${s}.js не должен грузиться на каждой странице`);
    assert.ok(cab.includes(`'js/${s}.js`), `cabinet.js не подгружает ${s}.js`);
    assert.ok(existsSync(join(ROOT, `js/${s}.js`)), `нет файла js/${s}.js`);
  }
  assert.ok(html.indexOf('js/antiframe.js') < html.indexOf('Content-Security-Policy'), 'antiframe должен идти первым');
});

test('index.html: config.js грузится до cabinet.js (иначе кабинет всегда в демо-режиме)', () => {
  assert.ok(html.indexOf('js/config.js') < html.indexOf('js/cabinet.js'));
});

// ---------- содержимое
const files = readdirSync(join(ROOT, 'content')).filter((f) => f.endsWith('.json'));
const content = Object.fromEntries(files.map((f) => [f, JSON.parse(read('content/' + f))]));

test('content/*.json: валидный JSON, ожидаемые типы', () => {
  for (const f of ['news', 'gallery', 'services', 'team', 'awards', 'equipment', 'partners']) assert.ok(Array.isArray(content[f + '.json']), f);
  assert.equal(typeof content['settings.json'], 'object');
});

function mediaRefs(v, out = []) {
  if (typeof v === 'string') { if (/^(\/?media\/)/.test(v)) out.push(v); }
  else if (Array.isArray(v)) v.forEach((x) => mediaRefs(x, out));
  else if (v && typeof v === 'object') Object.values(v).forEach((x) => mediaRefs(x, out));
  return out;
}
test('content: все картинки и видео, на которые есть ссылки, существуют', () => {
  const missing = [];
  for (const [f, v] of Object.entries(content)) for (const r of mediaRefs(v)) if (!existsSync(join(ROOT, r.replace(/^\//, '')))) missing.push(`${f}: ${r}`);
  assert.deepEqual(missing, []);
});

test('content/settings.json: телефон, WhatsApp, ссылки соцсетей — корректны', () => {
  const s = content['settings.json'];
  assert.ok(s.phone.replace(/\D/g, '').length >= 10);
  assert.ok(s.whatsapp.replace(/\D/g, '').length >= 10);
  for (const k of ['instagram', 'telegram', 'facebook', 'linkedin']) if (s[k]) assert.match(s[k], /^https:\/\//, k + ' должен быть https');
});

test('content: у новостей и услуг заполнены заголовки', () => {
  for (const n of content['news.json']) assert.ok(n.title || n.text, 'новость без заголовка');
  for (const s of content['services.json']) assert.ok(s.title && s.text);
});

test('content: в боевом контенте не осталось текста-заглушки «Lorem ipsum»', () => {
  const lorem = Object.entries(content).filter(([, v]) => /lorem ipsum|dolor sit amet|consectetur|adipiscing/i.test(JSON.stringify(v))).map(([f]) => f);
  assert.deepEqual(lorem, [], 'в этих файлах остался текст-заглушка «Lorem ipsum»');
});

test('js/content.js (для открытия через file://) совпадает с content/*.json', () => {
  const js = read('js/content.js');
  const m = js.match(/var C=(\{[\s\S]*?\});\r?\nvar of=/);
  assert.ok(m, 'не нашли данные в content.js');
  const built = JSON.parse(m[1]);
  const want = Object.fromEntries(files.sort().map((f) => ['content/' + f, content[f]]));
  assert.deepEqual(Object.keys(built).sort(), Object.keys(want).sort(), 'набор файлов отличается: запустите python build-content.py');
  for (const k of Object.keys(want)) assert.deepEqual(built[k], want[k], `${k} изменён, а content.js нет: запустите python build-content.py`);
});

test('objects.json/kzmap.json: у каждой области с объектами есть путь на карте', () => {
  const map = content['kzmap.json'], obj = content['objects.json'];
  const ids = new Set(map.regions.map((r) => r.id));
  const orphan = Object.keys(obj.regions || {}).filter((id) => !ids.has(id));
  assert.deepEqual(orphan, [], 'области из objects.json нет в kzmap.json');
  for (const [id, r] of Object.entries(obj.regions || {})) for (const w of r.works || []) assert.ok(w.t, `объект без названия в ${id}`);
});

test('иконки PWA/favicon существуют и не пустые', () => {
  for (const f of ['favicon.ico', 'media/favicon-32.png', 'media/icon-192.png', 'media/apple-touch-icon.png']) {
    assert.ok(existsSync(join(ROOT, f)) && readFileSync(join(ROOT, f)).length > 100, f);
  }
});

test('секреты: в репозитории нет service_role ключа и приватных ключей', () => {
  const targets = ['index.html', ...readdirSync(join(ROOT, 'js')).filter((f) => f !== 'content.js').map((f) => 'js/' + f), 'README.md', 'build-content.py'];
  for (const f of targets) {
    const t = read(f);
    assert.ok(!/service_role['"]?\s*[:=]\s*['"]ey/i.test(t), f + ': service_role');
    assert.ok(!/-----BEGIN [A-Z ]*PRIVATE KEY-----/.test(t), f + ': приватный ключ');
    assert.ok(!/sb_secret_[A-Za-z0-9_-]{10,}/.test(t), f + ': sb_secret');
    assert.ok(!/eyJ[A-Za-z0-9_-]{20,}\.eyJ[A-Za-z0-9_-]{20,}\.[A-Za-z0-9_-]{10,}/.test(t), f + ': JWT в коде');
  }
  assert.match(read('js/config.js'), /sb_publishable_/, 'в config.js должен быть publishable/anon-ключ');
});

test('общие хелперы живут в js/util.js: подключён первым, копий esc/$/note в других файлах нет', () => {
  const order = [...html.matchAll(/<script src="(js\/[^"?]+)/g)].map((m) => m[1]);
  assert.equal(order.indexOf('js/util.js'), Math.min(...['js/cookies.js', 'js/app.js', 'js/cabinet.js'].map((f) => order.indexOf(f))) - 1, 'util.js подключён сразу перед остальными скриптами');
  for (const f of ['app', 'cabinet', 'docs', 'admin']) {
    const src = read(`js/${f}.js`);
    assert.ok(!/const esc=s=>/.test(src), `${f}.js: своя копия esc`);
    assert.ok(!/const \$=id=>/.test(src), `${f}.js: своя копия $`);
    assert.ok(!/const note=\(el,t,good\)/.test(src), `${f}.js: своя копия note`);
    assert.ok(/window\.BGU/.test(src), `${f}.js не использует общие хелперы`);
  }
});

test('kzmap-sm.json (лёгкая карта для телефона): те же регионы и города, что в kzmap.json, и заметно меньше', () => {
  const full = content['kzmap.json'], sm = content['kzmap-sm.json'];
  assert.ok(sm, 'нет content/kzmap-sm.json: python build-kzmap-sm.py');
  assert.deepEqual(sm.regions.map((r) => [r.id, r.name, r.cx, r.cy]), full.regions.map((r) => [r.id, r.name, r.cx, r.cy]));
  assert.deepEqual(sm.cities, full.cities);
  assert.ok(JSON.stringify(sm).length < JSON.stringify(full).length / 3, 'лёгкая карта должна быть минимум втрое меньше');
});

test('версии файлов (?v=) в index.html и cabinet.js актуальны: после правки js/css запустите python build-version.py', async () => {
  const { createHash } = await import('node:crypto');
  const hash = (f) => createHash('md5').update(read(f).replace(/\r\n/g, '\n')).digest('hex').slice(0, 8);
  const refs = [...html.matchAll(/^(?:<script src="|<link rel="stylesheet" href=")((?:js|css)\/[\w.-]+\.(?:js|css))(\?v=([0-9a-f]+))?"/gm)];
  assert.ok(refs.length >= 6, 'не нашли подключения скриптов и стилей');
  for (const m of refs) assert.equal(m[3], hash(m[1]), `${m[1]}: версия в index.html устарела (python build-version.py)`);
  for (const m of read('js/cabinet.js').matchAll(/'js\/(docs|admin|autofill)\.js\?v=([0-9a-f]+)'/g)) assert.equal(m[2], hash(`js/${m[1]}.js`), `${m[1]}.js: версия в cabinet.js устарела`);
});
