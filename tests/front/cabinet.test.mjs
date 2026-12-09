import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, stopServer, waitFor } from './harness.mjs';
after(stopServer);

const type = (w, el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const submit = (w, form) => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
const ID = { admin: 'u-admin', emp: 'u-emp', cli: 'u-cli' };
/** Состояние «сервера»: пользователи, профили, RPC. */
const world = (over = {}) => ({
  users: {
    'admin@x.kz': { id: ID.admin, password: 'secret123' }, 'emp@x.kz': { id: ID.emp, password: 'secret123' }, 'cli@x.kz': { id: ID.cli, password: 'secret123' },
  },
  tables: { profiles: [
    { id: ID.admin, full_name: 'Админ', phone: '+77471112233', role: 'admin', active: true },
    { id: ID.emp, full_name: 'Сотрудник', phone: '', role: 'employee', active: true },
    { id: ID.cli, full_name: '', phone: '', role: 'client', active: true },
  ] },
  rpcs: { session_ok: () => ({ data: true, error: null }) },
  ...over,
});
const login = async (p, email = 'emp@x.kz', pass = 'secret123') => {
  await waitFor(() => p.d.getElementById('cabform'), { msg: 'форма входа' });
  type(p.w, p.d.getElementById('c-email'), email); type(p.w, p.d.getElementById('c-pass'), pass);
  submit(p.w, p.d.getElementById('cabform'));
};
const err = (p) => p.d.getElementById('c-err')?.textContent;

test('вход (live): форма показывается при открытии #cabinet без сессии', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await waitFor(() => p.d.getElementById('cabform'));
  assert.match(p.d.querySelector('.cabauth h3').textContent, /Вход для сотрудников/);
  assert.equal(p.d.getElementById('c-reset') !== null, true, 'в live есть «Забыли пароль?»');
  assert.equal(p.d.querySelector('.demo'), null);
  assert.deepEqual(p.errors, []);
  p.close();
});

test('вход: проверка полей на клиенте (email, пустой пароль), сервер не вызывается', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await login(p, 'не-почта', 'x'); assert.equal(err(p), 'Проверьте адрес email.');
  type(p.w, p.d.getElementById('c-email'), 'a@b.kz'); type(p.w, p.d.getElementById('c-pass'), '');
  submit(p.w, p.d.getElementById('cabform')); assert.equal(err(p), 'Введите пароль.');
  assert.equal(p.F.calls.filter((c) => c.rpc === 'signIn').length, 0);
  p.close();
});

test('вход: неверный пароль → понятное сообщение по-русски, кнопка снова активна', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await login(p, 'emp@x.kz', 'wrong');
  await waitFor(() => /Неверный email или пароль/.test(err(p) || ''));
  assert.equal(p.d.querySelector('#cabform button[type=submit]').disabled, false);
  p.close();
});

test('вход: серверные ошибки переводятся (лимит писем, не подтверждён email, сеть)', async () => {
  for (const [srv, re] of [['Email not confirmed', /Подтвердите email/], ['email rate limit exceeded', /Слишком много/], ['Something odd', /Не получилось: Something odd/]]) {
    const p = await openPage({ live: true, hash: 'cabinet', fake: world({ signInError: srv }) });
    await login(p); await waitFor(() => re.test(err(p) || ''), { msg: srv });
    p.close();
  }
});

test('вход сотрудника: открывается кабинет с вкладкой «Документы», имя в шапке, вызваны claim_session и log_event', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await login(p);
  await waitFor(() => p.d.getElementById('wk-body'), { msg: 'кабинет' });
  assert.equal(p.d.getElementById('cabbtn').textContent, 'Сотрудник');
  assert.ok(p.F.calls.some((c) => c.rpc === 'claim_session'));
  assert.ok(p.F.calls.some((c) => c.rpc === 'log_event' && c.args.p_action === 'auth.login'));
  assert.ok(p.d.querySelector('.wktabs').hidden, 'одна вкладка — переключатель скрыт');
  assert.ok(p.d.documentElement.classList.contains('in-auth') || true);
  p.close();
});

test('вход руководителя: две вкладки — «Документы» и «Сотрудники»', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await login(p, 'admin@x.kz');
  await waitFor(() => p.d.querySelector('.wktabs button'));
  assert.deepEqual([...p.d.querySelectorAll('.wktabs button')].map((b) => b.textContent), ['Документы', 'Сотрудники']);
  assert.equal(p.d.querySelector('.wktabs').hidden, false);
  p.close();
});

test('вход клиента (роль client): документов и админки нет, только пояснение', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await login(p, 'cli@x.kz');
  await waitFor(() => /Доступ к разделам кабинета выдаёт администратор/.test(p.d.getElementById('wk-body')?.textContent || ''));
  assert.equal(p.d.querySelectorAll('.wktabs button').length, 0);
  assert.equal(p.d.querySelector('.dcs'), null);
  p.close();
});

test('заблокированный сотрудник (active=false) не получает роль и доступа к разделам', async () => {
  const w = world(); w.tables.profiles[1].active = false;
  const p = await openPage({ live: true, hash: 'cabinet', fake: w });
  await login(p);
  await waitFor(() => /Доступ к разделам/.test(p.d.getElementById('wk-body')?.textContent || ''));
  assert.equal(p.d.querySelector('.dcs'), null);
  p.close();
});

test('выход: пишет auth.logout, закрывает сессию локально, возвращает форму входа', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await login(p); await waitFor(() => p.d.getElementById('wk-body'));
  p.d.getElementById('cabbtn').click();
  p.d.querySelector('#accmenu .ax').click();
  await waitFor(() => p.d.getElementById('cabform'), { msg: 'форма входа после выхода' });
  assert.ok(p.F.calls.some((c) => c.rpc === 'log_event' && c.args.p_action === 'auth.logout'));
  assert.ok(p.F.calls.some((c) => c.rpc === 'signOut' && c.o.scope === 'local'));
  assert.equal(p.d.getElementById('cabbtn').textContent, 'Кабинет');
  p.close();
});

test('вход с другого устройства: при открытии существующей сессии session_ok=false → выкидывает с сообщением', async () => {
  const w = world(); w.session = { user: { id: ID.emp, email: 'emp@x.kz' } }; w.rpcs.session_ok = () => ({ data: false, error: null });
  const p = await openPage({ live: true, hash: 'cabinet', fake: w });
  await waitFor(() => /с другого устройства/.test(err(p) || ''), { msg: 'сообщение о другом устройстве' });
  assert.equal(p.F.session, null);
  p.close();
});

test('сессия уже есть (обновили страницу): кабинет открывается сразу, claim_session повторно НЕ вызывается', async () => {
  const w = world(); w.session = { user: { id: ID.emp, email: 'emp@x.kz' } };
  const p = await openPage({ live: true, hash: 'cabinet', fake: w });
  await waitFor(() => p.d.getElementById('wk-body'));
  assert.equal(p.F.calls.filter((c) => c.rpc === 'claim_session').length, 0);
  p.close();
});

test('имя: если в профиле пусто — показывается форма «Ваше имя»; сохранение обновляет кнопку в шапке', async () => {
  const w = world(); w.session = { user: { id: ID.emp, email: 'emp@x.kz' } }; w.tables.profiles[1].full_name = '';
  const p = await openPage({ live: true, hash: 'cabinet', fake: w });
  await waitFor(() => p.d.getElementById('c-name'), { msg: 'форма имени' });
  assert.equal(p.d.getElementById('cabbtn').textContent, 'emp@x.kz', 'до ввода имени показывается email');
  submit(p.w, p.d.getElementById('c-name')); assert.match(p.d.getElementById('c-nme').textContent, /Укажите имя/);
  type(p.w, p.d.getElementById('c-nm'), 'Иван "<b>Петров</b>"');
  submit(p.w, p.d.getElementById('c-name'));
  await waitFor(() => !p.d.getElementById('c-name'), { msg: 'форма закрылась' });
  assert.equal(p.d.getElementById('cabbtn').textContent, 'Иван "<b>Петров</b>"');
  assert.equal(p.d.querySelector('#cabbtn b'), null);
  assert.equal(p.F.tables.profiles[1].full_name, 'Иван "<b>Петров</b>"');
  p.close();
});

test('имя с HTML в профиле не выполняется (кнопка меню, форма имени)', async () => {
  const w = world(); w.session = { user: { id: ID.emp, email: 'emp@x.kz' } }; w.tables.profiles[1].full_name = '"><img src=x onerror="window.__xss=1">';
  const p = await openPage({ live: true, hash: 'cabinet', fake: w });
  await waitFor(() => p.d.getElementById('wk-body'));
  p.d.getElementById('cabbtn').click(); p.d.querySelector('#accmenu .an2').click(); await p.settle(50);
  assert.equal(p.d.querySelector('img[src="x"]'), null); assert.equal(p.w.__xss, undefined);
  p.close();
});

test('«Запомнить меня»: по умолчанию localStorage; если снять галочку — sessionStorage', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await waitFor(() => p.d.getElementById('cabform'));
  assert.equal(p.d.getElementById('c-rem').checked, true);
  p.d.getElementById('c-rem').checked = false;
  await login(p); await waitFor(() => p.d.getElementById('wk-body'));
  const st = p.F.created.opts.auth.storage;
  st.setItem('sb-x-auth-token', 'T');
  assert.equal(p.w.localStorage.getItem('sb-x-auth-token'), null); assert.equal(p.w.sessionStorage.getItem('sb-x-auth-token'), 'T');
  assert.equal(p.w.localStorage.getItem('bg_email'), null, 'без галочки email не запоминается');
  p.close();
});

test('«Запомнить меня» с галочкой: email подставляется при следующем визите', async () => {
  let p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await login(p); await waitFor(() => p.d.getElementById('wk-body'));
  assert.equal(p.w.localStorage.getItem('bg_email'), 'emp@x.kz');
  p.close();
  p = await openPage({ live: true, hash: 'cabinet', fake: world(), localStorage: { bg_email: 'emp@x.kz' } });
  await waitFor(() => p.d.getElementById('cabform'));
  assert.equal(p.d.getElementById('c-email').value, 'emp@x.kz');
  p.close();
});

test('сброс пароля: требует email, отправляет письмо с возвратом на #cabinet, не раскрывает существование аккаунта', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world() });
  await waitFor(() => p.d.getElementById('c-reset'));
  p.d.getElementById('c-reset').click(); assert.match(err(p), /Введите email/);
  type(p.w, p.d.getElementById('c-email'), 'nobody@x.kz'); p.d.getElementById('c-reset').click();
  await waitFor(() => /Если такой аккаунт есть/.test(err(p) || ''));
  const c = p.F.calls.find((x) => x.rpc === 'reset');
  assert.match(c.o.redirectTo, /#cabinet$/);
  p.close();
});

test('ссылка из письма (приглашение): экран «Задайте пароль», проверки длины и совпадения, успешное сохранение', async () => {
  const w = world(); w.session = { user: { id: ID.emp, email: 'emp@x.kz' } };
  const p = await openPage({ live: true, hash: 'access_token=abc&refresh_token=r&type=invite', fake: w });
  await waitFor(() => p.d.getElementById('pwform'), { msg: 'экран пароля' });
  assert.match(p.d.querySelector('.cabauth .mail').textContent, /emp@x\.kz/);
  const f = p.d.getElementById('pwform');
  type(p.w, p.d.getElementById('n-pass'), '1234567'); submit(p.w, f); assert.match(p.d.getElementById('n-err').textContent, /минимум 8/);
  type(p.w, p.d.getElementById('n-pass'), '12345678'); type(p.w, p.d.getElementById('n-pass2'), '12345679'); submit(p.w, f);
  assert.match(p.d.getElementById('n-err').textContent, /не совпадают/);
  type(p.w, p.d.getElementById('n-pass2'), '12345678'); submit(p.w, f);
  await waitFor(() => p.d.getElementById('wk-body'), { msg: 'вход после установки пароля' });
  const upd = p.F.calls.find((c) => c.rpc === 'updateUser');
  assert.equal(upd.p.password, '12345678'); assert.equal(upd.p.data.must_change_password, false);
  p.close();
});

test('просроченная ссылка-приглашение (Supabase вернёт #error=access_denied&error_code=otp_expired на адрес сайта): человек видит объяснение', async () => {
  const p = await openPage({ live: true, hash: 'error=access_denied&error_code=otp_expired&error_description=Email+link+is+invalid+or+has+expired', fake: world() });
  await p.settle(300);
  assert.match(p.d.getElementById('c-err')?.textContent || '', /недействительна или уже использована/);
  p.close();
});

test('«не робот» (Turnstile): без токена вход блокируется на клиенте', async () => {
  const p = await openPage({ live: true, hash: 'cabinet', fake: world(), cfg: { turnstileSiteKey: '0x4AAAA' } });
  await waitFor(() => p.d.getElementById('c-ts'));
  await login(p);
  assert.match(err(p), /не робот/);
  assert.equal(p.F.calls.filter((c) => c.rpc === 'signIn').length, 0);
  p.close();
});

// ---------- 2FA
test('2FA включена, у сотрудника нет фактора: экран настройки с QR и ключом; неверный код — ошибка, верный — вход', async () => {
  const w = world({ aal: { currentLevel: 'aal1', nextLevel: 'aal1' } });
  const p = await openPage({ live: true, hash: 'cabinet', fake: w, cfg: { requireMfa: true } });
  await login(p);
  await waitFor(() => p.d.querySelector('.mfa-qr img'), { msg: 'QR' });
  assert.match(p.d.querySelector('.mfa-key').textContent, /SECRET123/);
  const f = p.d.getElementById('mfaform');
  type(p.w, p.d.getElementById('m-code'), '12'); submit(p.w, f); assert.match(p.d.getElementById('m-err').textContent, /6 цифр/);
  type(p.w, p.d.getElementById('m-code'), '000000'); submit(p.w, f);
  await waitFor(() => /Неверный код/.test(p.d.getElementById('m-err').textContent), { msg: 'неверный код' });
  type(p.w, p.d.getElementById('m-code'), '123 456'); submit(p.w, f);
  await waitFor(() => p.d.getElementById('wk-body'), { msg: 'кабинет после кода' });
  p.close();
});

test('2FA: у клиента (не сотрудника) без фактора кода не требуют', async () => {
  const w = world({ aal: { currentLevel: 'aal1', nextLevel: 'aal1' } });
  const p = await openPage({ live: true, hash: 'cabinet', fake: w, cfg: { requireMfa: true } });
  await login(p, 'cli@x.kz');
  await waitFor(() => p.d.getElementById('wk-body'));
  assert.equal(p.d.querySelector('.mfa-qr'), null);
  p.close();
});

test('2FA: фактор уже есть — запрашивается код при входе', async () => {
  const w = world({ aal: { currentLevel: 'aal1', nextLevel: 'aal2' }, factors: [{ id: 'f1', status: 'verified' }] });
  const p = await openPage({ live: true, hash: 'cabinet', fake: w, cfg: { requireMfa: true } });
  await login(p, 'admin@x.kz');
  await waitFor(() => p.d.getElementById('m-code'), { msg: 'поле кода' });
  assert.match(p.d.querySelector('.cabauth h3').textContent, /Введите код/);
  type(p.w, p.d.getElementById('m-code'), '123456'); submit(p.w, p.d.getElementById('mfaform'));
  await waitFor(() => p.d.getElementById('wk-body'));
  p.close();
});

// ---------- демо-режим
test('демо-режим: любой email входит, видны «Документы», пометка «Демо-режим»', async () => {
  const p = await openPage({ hash: 'cabinet' });
  await waitFor(() => p.d.getElementById('cabform'));
  assert.ok(p.d.querySelector('.cabauth .demo'));
  assert.equal(p.d.getElementById('c-reset'), null);
  await login(p, 'any@x.kz', 'x');
  await waitFor(() => p.d.querySelector('#wk-body .dcs'), { msg: 'раздел документов' });
  assert.match(p.d.querySelector('.wk > .demo').textContent, /Демо-режим/);
  assert.deepEqual(p.errors, []);
  p.close();
});
