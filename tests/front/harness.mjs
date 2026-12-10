// Стенд фронтенда: настоящий index.html + js/* в jsdom. Статику отдаёт локальный сервер;
// тяжёлые библиотеки (карта, OCR, PDF) заменены пустышками, Supabase — по необходимости тестовым клиентом.
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { existsSync, statSync } from 'node:fs';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { JSDOM, VirtualConsole, ResourceLoader } from 'jsdom';

export const FAKE_SB = readFileSync(join(fileURLToPath(import.meta.url), '..', 'fake-supabase-browser.js'), 'utf8');
export const ROOT = join(fileURLToPath(import.meta.url), '..', '..', '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.css': 'text/css', '.pdf': 'application/pdf' };
const BLOCK = /vendor\/(leaflet|tess|pdf|exceljs|xlsx|mammoth|jszip)/;

let server, base;
export async function startServer() {
  if (server) return base;
  server = http.createServer(async (req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const f = normalize(join(ROOT, p === '/' ? 'index.html' : p));
    if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { res.writeHead(404); return res.end('nf'); }
    res.writeHead(200, { 'Content-Type': MIME[extname(f)] || 'application/octet-stream' }); res.end(await readFile(f));
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${server.address().port}/`;
  return base;
}
const OPEN = new Set();
export const stopServer = () => new Promise((r) => {
  for (const w of OPEN) { try { w.close(); } catch {} } OPEN.clear(); if (!server) return r(); const s = server; server = null; s.close(() => r()); s.closeAllConnections?.(); });

const cfgJs = (live, extra) => 'window.BG_CONFIG=' + JSON.stringify({ supabaseUrl: live ? 'https://fake.supabase.test' : '', supabaseKey: live ? 'sb_publishable_fake' : '', turnstileSiteKey: '', requireMfa: false, ...extra }) + ';';

const done = (buf) => Object.assign(Promise.resolve(Buffer.from(buf)), { abort() {} }); // jsdom ждёт у промиса abort()
class Loader extends ResourceLoader {
  constructor(o) { super(); this.o = o; }
  fetch(url, opts) {
    const u = new URL(url);
    if (BLOCK.test(u.pathname)) return done('');
    if (u.pathname === '/js/config.js') return done(cfgJs(this.o.live, this.o.cfg));
    if (u.pathname === '/vendor/supabase.js' && this.o.supabaseScript) return done(this.o.supabaseScript);
    if (u.origin !== new URL(base).origin) return done('');
    return super.fetch(url, opts);
  }
}

/** Открывает страницу. opts: { hash, live, supabaseScript, localStorage:{k:v}, beforeParse(window) }. */
export async function openPage({ hash = '', live = false, fake = null, supabaseScript = live ? FAKE_SB : null, cfg = {}, localStorage: ls = {}, beforeParse, userAgent } = {}) {
  const b = await startServer();
  const errors = [], logs = [];
  const vc = new VirtualConsole();
  vc.on('jsdomError', (e) => errors.push(e.detail?.message || e.message));
  vc.on('error', (...a) => errors.push(a.join(' ')));
  vc.on('warn', (...a) => logs.push(['warn', ...a]));
  const dom = await JSDOM.fromURL(b + (hash ? '#' + hash : ''), {
    runScripts: 'dangerously', resources: new Loader({ live, supabaseScript, cfg }), pretendToBeVisual: true, virtualConsole: vc, userAgent,
    beforeParse(w) {
      for (const [k, v] of Object.entries(ls)) w.localStorage.setItem(k, v);
      w.fetch = (u, o) => fetch(new URL(u, b), o);
      w.matchMedia ??= (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} });
      w.ResizeObserver = class { observe() {} disconnect() {} unobserve() {} };
      w.IntersectionObserver = class { constructor(cb) { this.cb = cb; } observe(el) { Promise.resolve().then(() => this.cb([{ isIntersecting: true, target: el }])); } disconnect() {} unobserve() {} takeRecords() { return []; } };
      w.scrollTo = () => {};
      w.HTMLElement.prototype.scrollIntoView = () => {};
      w.SVGElement.prototype.getBBox = () => ({ x: 0, y: 0, width: 10, height: 10 });
      // jsdom не умеет «form.<имя поля>» (в браузерах работает, код сайта на это рассчитывает)
      for (const n of ['title', 'type', 'parent', 'status', 'until', 'signed', 'paid', 'amount', 'num', 'date', 'kw', 'file', 'comment']) {
        Object.defineProperty(w.HTMLFormElement.prototype, n, { configurable: true, get() { return this.elements.namedItem(n); } });
      }
      w.__errors = errors;
      if (live || fake) w.__FAKE = { users: {}, tables: {}, calls: [], rpcs: {}, fns: {}, session: null, ...(fake || {}) };
      beforeParse?.(w);
    },
  });
  const w = dom.window; OPEN.add(w);
  await new Promise((r) => (w.document.readyState === 'complete' ? r() : w.addEventListener('load', r)));
  const settle = (ms = 30) => new Promise((r) => setTimeout(r, ms));
  await settle(60);
  return { dom, w, d: w.document, errors, logs, settle, F: w.__FAKE, // Закрываем с задержкой: страница успевает доделать начатые запросы (иначе её код падает в уже закрытом окне).
    close: () => { setTimeout(() => { try { w.close(); } catch {} }, 250).unref?.(); } };
}

/** Ждёт, пока условие станет истинным (опрос), иначе бросает ошибку. */
export async function waitFor(fn, { timeout = 3000, step = 20, msg = 'условие не выполнилось' } = {}) {
  const t0 = Date.now();
  for (;;) {
    let v; try { v = fn(); } catch { v = false; }
    if (v) return v;
    if (Date.now() - t0 > timeout) throw new Error('waitFor: ' + msg);
    await new Promise((r) => setTimeout(r, step));
  }
}
