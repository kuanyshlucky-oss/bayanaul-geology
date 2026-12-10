// Вход и админка в настоящем браузере. Вместо реального Supabase подставляется тестовый клиент
// (tests/front/fake-supabase-browser.js) с «сервером» в памяти страницы — боевая база не затрагивается.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const FAKE_SB = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'front', 'fake-supabase-browser.js'), 'utf8');
const CFG = 'window.BG_CONFIG=' + JSON.stringify({ supabaseUrl: 'https://fake.supabase.test', supabaseKey: 'sb_publishable_fake', turnstileSiteKey: '', requireMfa: false }) + ';';

// Состояние и «серверные» функции живут в странице (их нельзя передать как объекты, поэтому строка).
const WORLD = `
window.__FAKE = { calls: [], session: null, tables: {}, fail: {},
  users: { 'admin@x.kz': { id: 'u-admin', password: 'secret123' }, 'emp@x.kz': { id: 'u-emp', password: 'secret123' }, 'cli@x.kz': { id: 'u-cli', password: 'secret123' } },
  rpcs: {
    session_ok: () => ({ data: true, error: null }),
    storage_usage: () => ({ data: { bytes: 104857600, files: 12, trash_bytes: 1048576, trash_docs: 2, old_trash_docs: 1 }, error: null }),
    audit_list: (a) => { const all = Array.from({ length: 70 }, (_, i) => ({ id: 1000 - i, at: '2026-03-01T10:00:00Z', action: i % 2 ? 'auth.login' : 'doc.view', who_name: 'Босс', who_email: 'a@x.kz', details: { title: 'Док ' + i } })); const rows = all.filter((r) => (!a.p_before || r.id < a.p_before) && (!a.p_action || r.action.startsWith(a.p_action))); return { data: rows.slice(0, a.p_limit), error: null }; },
  },
  fns: {} };
(function () {
  const F = window.__FAKE;
  F.tables.profiles = [
    { id: 'u-admin', full_name: 'Босс', phone: '', role: 'admin', active: true },
    { id: 'u-emp', full_name: 'Сотрудник', phone: '', role: 'employee', active: true },
    { id: 'u-cli', full_name: '', phone: '', role: 'client', active: true }];
  const staff = [
    { id: 'u-admin', full_name: 'Босс', email: 'admin@x.kz', role: 'admin', active: true, last_sign_in_at: '2026-03-01T10:00:00Z' },
    { id: 'u-emp', full_name: 'Сотрудник', email: 'emp@x.kz', role: 'employee', active: true, last_sign_in_at: null }];
  F.staff = staff; F.adminCalls = [];
  F.fns['admin-users'] = ({ body }) => {
    if (body.action !== 'list') F.adminCalls.push(JSON.parse(JSON.stringify(body)));
    const u = (id) => staff.find((x) => x.id === id);
    switch (body.action) {
      case 'list': return { data: { me: 'u-admin', users: staff.map((x) => ({ ...x })) }, error: null };
      case 'create': staff.push({ id: 'n' + staff.length, full_name: body.full_name, email: body.email, role: body.role, active: true, last_sign_in_at: null });
        return { data: { ok: true, tempPassword: body.mode === 'password' ? (body.password || 'GenPass123') : undefined }, error: null };
      case 'setRole': u(body.id).role = body.role; return { data: { ok: true }, error: null };
      case 'setActive': u(body.id).active = body.active; return { data: { ok: true }, error: null };
      case 'setTempPassword': return { data: { ok: true, tempPassword: 'Temp-Pass-9' }, error: null };
      case 'purgeTrash': return { data: { ok: true, docs: 1, files: 2 }, error: null };
      default: return { data: { ok: true }, error: null };
    }
  };
})();`;

export async function openLive(page, hash) {
  const problems = [];
  await page.route(/^https?:\/\/(?!127\.0\.0\.1)/, (r) => r.abort());
  await page.route(/\/js\/config\.js/, (r) => r.fulfill({ contentType: 'text/javascript', body: CFG }));
  await page.route('**/vendor/supabase.js', (r) => r.fulfill({ contentType: 'text/javascript', body: FAKE_SB }));
  await page.addInitScript(WORLD);
  page.on('pageerror', (e) => problems.push('JS: ' + e.message));
  page.on('console', (m) => { const t = m.text(); if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|net::|Cross-Origin Request Blocked|NetworkError/.test(t)) problems.push('console: ' + t); });
  await page.goto('/#' + hash);
  return problems;
}

export async function loginAs(page, email, pass = 'secret123') {
  await page.fill('#c-email', email); await page.fill('#c-pass', pass);
  await page.locator('#cabform button[type=submit]').click();
}
