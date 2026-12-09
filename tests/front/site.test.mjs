import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { openPage, stopServer, waitFor, ROOT } from './harness.mjs';
after(stopServer);

const type = (w, el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const submit = (w, form) => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));

test('главная (демо-режим): нет ошибок JavaScript, контент отрисован', async () => {
  const p = await openPage();
  await waitFor(() => p.d.querySelectorAll('#cards .card').length > 0, { msg: 'карточки услуг' });
  assert.deepEqual(p.errors, []);
  assert.ok(p.d.querySelectorAll('#cards .card').length >= 4);
  assert.ok(p.d.querySelectorAll('#f-svc option').length >= 6, 'список услуг в форме');
  assert.match(p.d.getElementById('yr').textContent, new RegExp(String(new Date().getFullYear())));
  p.close();
});

test('главная (live с тестовым Supabase): нет ошибок JavaScript', async () => {
  const p = await openPage({ live: true });
  await p.settle(200);
  assert.deepEqual(p.errors, []);
  p.close();
});

test('роутинг: #cabinet показывает только кабинет, #news — новости, пустой хэш — главную', async () => {
  const p = await openPage({ hash: 'cabinet' });
  const vis = () => [...p.d.querySelectorAll('[data-pg]')].filter((x) => !x.classList.contains('off')).map((x) => x.id);
  assert.deepEqual(vis(), ['cabinet']);
  assert.equal(p.d.documentElement.dataset.page, 'cabinet');
  p.w.location.hash = '#news'; await p.settle(30);
  assert.equal(p.d.documentElement.dataset.page, 'news');
  assert.ok(vis().includes('news') && !vis().includes('cabinet'));
  p.w.location.hash = ''; await p.settle(30);
  assert.equal(p.d.documentElement.dataset.page, 'home');
  p.w.location.hash = '#docs'; await p.settle(30);
  assert.equal(p.d.documentElement.dataset.page, 'cabinet', '#docs (старые ссылки) открывает кабинет');
  p.w.location.hash = '#несуществует'; await p.settle(30);
  assert.equal(p.d.documentElement.dataset.page, 'cabinet', 'неизвестный хэш не меняет страницу');
  p.close();
});

test('форма заявки: проверка имени и телефона (≥10 цифр)', async () => {
  const p = await openPage(); const { d, w } = p;
  const form = d.getElementById('form'), err = d.getElementById('err'), ok = d.getElementById('ok');
  submit(w, form); assert.match(err.textContent, /Укажите имя и телефон/); assert.ok(!ok.classList.contains('show'));
  type(w, d.getElementById('f-name'), 'Иван'); type(w, d.getElementById('f-phone'), '+7 747 12');
  submit(w, form); assert.match(err.textContent, /не менее 10 цифр/);
  type(w, d.getElementById('f-name'), '   '); type(w, d.getElementById('f-phone'), '+7 747 279 22 71');
  submit(w, form); assert.match(err.textContent, /Укажите имя/, 'имя из пробелов не принимается');
  p.close();
});

test('форма заявки: успех — сообщение, ссылка WhatsApp с текстом заявки, поля с «опасными» символами экранируются', async () => {
  const p = await openPage(); const { d, w } = p;
  type(w, d.getElementById('f-name'), '<img src=x onerror=alert(1)>Иван'); type(w, d.getElementById('f-phone'), '+7 747 279 22 71');
  type(w, d.getElementById('f-msg'), 'Скважина & "геология" <b>');
  submit(w, d.getElementById('form'));
  const ok = d.getElementById('ok');
  assert.ok(ok.classList.contains('show'));
  assert.equal(ok.querySelector('img'), null, 'имя не должно становиться HTML');
  assert.match(ok.textContent, /Иван/);
  const wa = ok.querySelector('a.wa').href;
  assert.match(wa, /^https:\/\/wa\.me\/\d+\?text=/);
  const text = decodeURIComponent(wa.split('text=')[1]);
  assert.match(text, /Телефон: \+7 747 279 22 71/); assert.match(text, /Объект и задача: Скважина & "геология" <b>/);
  p.close();
});

test('форма заявки (live): заявка сохраняется в таблицу requests с нужными полями, user_id пуст у анонима', async () => {
  const p = await openPage({ live: true }); const { d, w } = p;
  type(w, d.getElementById('f-name'), 'Иван'); type(w, d.getElementById('f-phone'), '+7 747 279 22 71'); type(w, d.getElementById('f-msg'), 'Нужна скважина');
  submit(w, d.getElementById('form'));
  await waitFor(() => p.F.calls.some((c) => c.table === 'requests' && c.op === 'insert'), { msg: 'insert в requests' });
  const row = JSON.parse(JSON.stringify(p.F.calls.find((c) => c.table === 'requests').patch));
  assert.deepEqual(row, { user_id: null, name: 'Иван', phone: '+7 747 279 22 71', service: d.getElementById('f-svc').value, message: 'Нужна скважина' });
  assert.ok(row.service.length > 0);
  p.close();
});

test('форма заявки (live): слишком длинные значения не должны молча теряться (ограничения БД: имя ≤120, телефон ≤40, сообщение ≤2000)', async () => {
  const p = await openPage({ live: true }); const { d, w } = p;
  type(w, d.getElementById('f-name'), 'Иван'); type(w, d.getElementById('f-phone'), '+7 747 279 22 71'); type(w, d.getElementById('f-msg'), 'я'.repeat(2500));
  const msgField = d.getElementById('f-msg');
  submit(w, d.getElementById('form'));
  await p.settle(100);
  const ins = p.F.calls.find((c) => c.table === 'requests' && c.op === 'insert');
  const limited = Number(msgField.getAttribute('maxlength')) > 0 && Number(msgField.getAttribute('maxlength')) <= 2000;
  assert.ok(limited || (ins && ins.patch.message.length <= 2000), 'сообщение 2500 символов уходит в БД как есть');
  p.close();
});

test('форма заявки: у полей есть ограничение длины (maxlength) как в БД', async () => {
  const p = await openPage();
  for (const [id, max] of [['f-name', 120], ['f-phone', 40], ['f-msg', 2000]]) {
    const m = Number(p.d.getElementById(id).getAttribute('maxlength'));
    assert.ok(m > 0 && m <= max, `${id}: maxlength=${m}`);
  }
  p.close();
});

test('форма заявки: у телефона нет «inputmode»/тип tel и подсказка +7', async () => {
  const p = await openPage(); const f = p.d.getElementById('f-phone');
  assert.equal(f.type, 'tel'); assert.equal(f.placeholder, '+7');
  p.close();
});

test('меню: кнопка-бургер переключает aria-expanded', async () => {
  const p = await openPage();
  const b = p.d.getElementById('menu'); b.click();
  assert.equal(b.getAttribute('aria-expanded'), 'true'); assert.ok(p.d.getElementById('nav').classList.contains('open'));
  p.d.querySelector('#nav a').click();
  assert.equal(b.getAttribute('aria-expanded'), 'false');
  p.close();
});

test('cookies-уведомление: показывается, закрывается, больше не возвращается', async () => {
  let p = await openPage();
  assert.ok(p.d.querySelector('.ckb'), 'баннер должен показываться при первом визите');
  p.d.querySelector('.ckb button').click();
  assert.equal(p.d.querySelector('.ckb'), null);
  assert.equal(p.w.localStorage.getItem('bg_cookies_ok'), '1');
  p.close();
  p = await openPage({ localStorage: { bg_cookies_ok: '1' } });
  assert.equal(p.d.querySelector('.ckb'), null);
  p.close();
});

const antiframe = readFileSync(join(ROOT, 'js', 'antiframe.js'), 'utf8');
const runAntiframe = (win, doc) => new Function('window', 'document', antiframe)(win, doc);

test('защита от фрейма: страница не во фрейме — ничего не делает', () => {
  const win = { location: { href: 'https://site/' } }; win.top = win; win.self = win;
  const doc = { documentElement: { style: {} } };
  runAntiframe(win, doc);
  assert.equal(doc.documentElement.style.display, undefined);
});

test('защита от фрейма: страница во фрейме уводит верхнее окно на свой адрес', () => {
  const top = { location: { href: 'https://evil/' } };
  const win = { location: { href: 'https://site/' }, top }; win.self = win;
  const doc = { documentElement: { style: {} } };
  runAntiframe(win, doc);
  assert.equal(top.location.href, 'https://site/');
});

test('защита от фрейма: если уводить нельзя (кросс-доменный запрет) — содержимое скрывается', () => {
  const win = { location: { href: 'https://site/' } }; win.self = win;
  Object.defineProperty(win, 'top', { get() { return { location: { set href(_) { throw new Error('SecurityError'); } } }; } });
  const doc = { documentElement: { style: {} } };
  runAntiframe(win, doc);
  assert.equal(doc.documentElement.style.display, 'none');
});

test('тёмная тема кабинета восстанавливается из localStorage', async () => {
  const p = await openPage({ localStorage: { bg_dark: '1' } });
  assert.ok(p.d.documentElement.classList.contains('cab-dark'));
  p.close();
});

test('новости/услуги: «вредные» данные из content/*.json не превращаются в HTML', async () => {
  const evil = '<img src=x onerror="window.__xss=1">';
  const p = await openPage({
    beforeParse(w) {
      const real = w.fetch;
      w.fetch = async (u, o) => {
        const k = String(u).split('?')[0];
        if (k === 'content/services.json') return new Response(JSON.stringify([{ title: evil, text: evil, items: [evil] }]), { headers: { 'Content-Type': 'application/json' } });
        if (k === 'content/news.json') return new Response(JSON.stringify([{ date: '2026-01-01', tag: evil, title: evil, text: evil, images: [], link: '' }]), { headers: { 'Content-Type': 'application/json' } });
        if (k === 'content/team.json') return new Response(JSON.stringify([{ name: evil, role: evil, text: evil, photo: '' }]), { headers: { 'Content-Type': 'application/json' } });
        return real(u, o);
      };
    },
  });
  await p.settle(300);
  for (const sel of ['#cards', '#newsl', '#teaml']) assert.equal(p.d.querySelector(sel + ' img[src="x"]'), null, sel);
  assert.equal(p.w.__xss, undefined);
  assert.deepEqual(p.errors, []);
  p.close();
});

test('каждая секция меню ведёт на существующий раздел', async () => {
  const p = await openPage();
  const pages = new Set([...p.d.querySelectorAll('[data-pg]')].flatMap((s) => s.dataset.pg.split(' ')));
  for (const a of p.d.querySelectorAll('[data-nav]')) assert.ok(a.dataset.nav === 'home' || pages.has(a.dataset.nav), 'нет раздела ' + a.dataset.nav);
  for (const a of p.d.querySelectorAll('a[href^="#"]')) {
    const id = a.getAttribute('href').slice(1);
    if (id && id !== 'top') assert.ok(p.d.getElementById(id) || id === 'docs' || id === 'admin', 'битая якорная ссылка #' + id);
  }
  p.close();
});
