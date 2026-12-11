import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, stopServer, waitFor } from './harness.mjs';
after(stopServer);

const type = (w, el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const submit = (w, form) => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click', { bubbles: true, cancelable: true }));
const EVIL = '<img src=x onerror="window.__xss=1">';

/** «Сервер» admin-users в памяти. */
function server(users) {
  const S = { users, calls: [] };
  const handler = ({ body }) => {
    S.calls.push(body);
    const u = (id) => S.users.find((x) => x.id === id);
    switch (body.action) {
      case 'list': return { data: { me: 'a1', users: S.users.map((x) => ({ ...x })) }, error: null };
      case 'create': {
        if (S.createError) return { data: { error: S.createError }, error: null };
        S.users.push({ id: 'n' + S.users.length, full_name: body.full_name, email: body.email, role: body.role, active: true, last_sign_in_at: null });
        return { data: { ok: true, id: 'n', tempPassword: body.mode === 'password' ? (body.password || 'GenPass123') : undefined }, error: null };
      }
      case 'setRole': u(body.id).role = body.role; return { data: { ok: true }, error: null };
      case 'setActive': u(body.id).active = body.active; return { data: { ok: true }, error: null };
      case 'setTempPassword': return { data: { ok: true, tempPassword: 'Temp-Pass-9' }, error: null };
      case 'resetPassword': case 'resetMfa': return { data: { ok: true }, error: null };
      case 'purgeTrash': return { data: { ok: true, docs: 2, files: 3 }, error: null };
    }
    return { data: { error: 'Неизвестное действие' }, error: null };
  };
  return { S, handler };
}
const U = (o) => ({ role: 'employee', active: true, full_name: 'Имя', last_sign_in_at: '2026-03-01T10:00:00Z', ...o });

async function adminPage({ users, fake = {}, usage, audit } = {}) {
  const sv = server(users ?? [U({ id: 'a1', email: 'a@x.kz', role: 'admin', full_name: 'Босс' }), U({ id: 'e1', email: 'e@x.kz' })]);
  const p = await openPage({
    live: true, hash: 'admin',
    fake: {
      session: { user: { id: 'a1', email: 'a@x.kz' } },
      tables: { profiles: [{ id: 'a1', role: 'admin', active: true, full_name: 'Босс' }] },
      fns: { 'admin-users': sv.handler },
      rpcs: {
        session_ok: () => ({ data: true, error: null }),
        storage_usage: () => ({ data: usage ?? { bytes: 104857600, files: 12, trash_bytes: 1048576, trash_docs: 2, old_trash_docs: 1 }, error: null }),
        audit_list: () => ({ data: audit ?? [], error: null }),
      },
      ...fake,
    },
  });
  p.sv = sv;
  await waitFor(() => p.d.getElementById('a-rows'), { msg: 'таблица сотрудников' });
  return p;
}
const adminCalls = (p) => p.sv.S.calls.filter((c) => c.action !== 'list').map((c) => JSON.parse(JSON.stringify(c)));

test('админка: таблица сотрудников, форма создания, хранилище и журнал отрисованы без ошибок JS', async () => {
  const p = await adminPage();
  assert.equal(p.d.querySelectorAll('#a-rows tr').length, 2);
  await waitFor(() => /Занято/.test(p.d.getElementById('a-store').textContent), { msg: 'хранилище' });
  await waitFor(() => p.d.getElementById('a-lrows'), { msg: 'журнал' });
  assert.deepEqual(p.errors, []);
  p.close();
});

test('админка: имена и email с HTML выводятся как текст', async () => {
  const p = await adminPage({ users: [U({ id: 'a1', email: 'a@x.kz', role: 'admin', full_name: EVIL }), U({ id: 'e1', email: EVIL + '@x.kz', full_name: EVIL })], audit: [{ id: 1, at: '2026-03-01T10:00:00Z', action: EVIL, who_name: EVIL, who_email: EVIL, details: { title: EVIL, file: EVIL } }] });
  await waitFor(() => p.d.querySelector('#a-lrows tr'));
  assert.equal(p.d.querySelector('img[src="x"]'), null); assert.equal(p.w.__xss, undefined);
  p.close();
});

test('админка: единственный администратор — роль, блокировка и свой аккаунт защищены от изменения в интерфейсе', async () => {
  const p = await adminPage();
  const row = (id) => p.d.querySelector(`#a-rows tr[data-id="${id}"]`);
  assert.equal(row('a1').querySelector('select[data-act=role]').disabled, true);
  assert.equal(row('a1').querySelector('button[data-act=toggle]').disabled, true);
  assert.equal(row('e1').querySelector('select[data-act=role]').disabled, false);
  assert.equal(row('e1').querySelector('button[data-act=toggle]').disabled, false);
  p.close();
});

test('админка: у второго админа блокировка доступна, но не для себя', async () => {
  const p = await adminPage({ users: [U({ id: 'a1', email: 'a@x.kz', role: 'admin' }), U({ id: 'a2', email: 'b@x.kz', role: 'admin' })] });
  assert.equal(p.d.querySelector('tr[data-id="a1"] button[data-act=toggle]').disabled, true, 'себя блокировать нельзя');
  assert.equal(p.d.querySelector('tr[data-id="a2"] button[data-act=toggle]').disabled, false);
  assert.equal(p.d.querySelector('tr[data-id="a1"] select[data-act=role]').disabled, false, 'админов двое — роль менять можно');
  p.close();
});

test('создание: проверки на клиенте (имя, email, длина пароля) — сервер не вызывается', async () => {
  const p = await adminPage();
  const f = p.d.getElementById('af'), er = p.d.getElementById('a-err');
  submit(p.w, f); assert.match(er.textContent, /Укажите имя/);
  type(p.w, p.d.getElementById('a-name'), 'Иван'); type(p.w, p.d.getElementById('a-email'), 'плохой'); submit(p.w, f); assert.match(er.textContent, /адрес email/);
  type(p.w, p.d.getElementById('a-email'), 'i@x.kz'); type(p.w, p.d.getElementById('a-pw'), '1234567'); submit(p.w, f); assert.match(er.textContent, /от 8 до 72/);
  type(p.w, p.d.getElementById('a-pw'), 'x'.repeat(73)); submit(p.w, f); assert.match(er.textContent, /от 8 до 72/);
  assert.equal(adminCalls(p).length, 0);
  p.close();
});

test('создание с паролем: показывает логин и пароль один раз, сотрудник появляется в таблице', async () => {
  const p = await adminPage();
  type(p.w, p.d.getElementById('a-name'), 'Иван'); type(p.w, p.d.getElementById('a-email'), 'i@x.kz');
  submit(p.w, p.d.getElementById('af'));
  await waitFor(() => p.d.getElementById('pw-p'), { msg: 'блок с паролем' });
  assert.equal(p.d.getElementById('pw-l').textContent, 'i@x.kz'); assert.equal(p.d.getElementById('pw-p').textContent, 'GenPass123');
  assert.equal(p.d.querySelectorAll('#a-rows tr').length, 3);
  assert.deepEqual(adminCalls(p)[0], { action: 'create', full_name: 'Иван', email: 'i@x.kz', role: 'employee', mode: 'password' });
  p.close();
});

test('создание с приглашением: поле пароля скрыто, пароль не показывается, пишется «Приглашение отправлено»', async () => {
  const p = await adminPage();
  const inv = p.d.querySelector('input[name=a-mode][value=invite]'); inv.checked = true; inv.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  assert.equal(p.d.getElementById('a-pwl').hidden, true);
  type(p.w, p.d.getElementById('a-name'), 'Мария'); type(p.w, p.d.getElementById('a-email'), 'm@x.kz');
  type(p.w, p.d.getElementById('a-pw'), 'не-должен-уйти');
  submit(p.w, p.d.getElementById('af'));
  await waitFor(() => /Приглашение отправлено на m@x\.kz/.test(p.d.getElementById('a-err').textContent), { msg: 'сообщение' });
  assert.equal(p.d.getElementById('pw-p'), null);
  assert.equal(adminCalls(p)[0].password, undefined, 'пароль не уходит на сервер в режиме приглашения');
  p.close();
});

test('создание: ошибка сервера показывается, кнопка снова активна', async () => {
  const p = await adminPage();
  p.sv.S.createError = 'Не удалось создать аккаунт: слабый пароль';
  type(p.w, p.d.getElementById('a-name'), 'Иван'); type(p.w, p.d.getElementById('a-email'), 'i@x.kz'); submit(p.w, p.d.getElementById('af'));
  await waitFor(() => /слабый пароль/.test(p.d.getElementById('a-err').textContent));
  assert.equal(p.d.querySelector('#af button[type=submit]').disabled, false);
  p.close();
});

test('блокировка: без подтверждения ничего не отправляется; с подтверждением — статус меняется', async () => {
  const p = await adminPage(); let ok = false; p.w.confirm = () => ok;
  const btn = () => p.d.querySelector('tr[data-id="e1"] button[data-act=toggle]');
  click(btn()); await p.settle(40); assert.equal(adminCalls(p).length, 0); assert.equal(btn().disabled, false);
  ok = true; click(btn());
  await waitFor(() => /заблокирован/.test(p.d.getElementById('a-msg').textContent), { msg: 'блокировка' });
  assert.deepEqual(adminCalls(p).at(-1), { action: 'setActive', id: 'e1', active: false });
  assert.match(p.d.querySelector('tr[data-id="e1"] .st').textContent, /Заблокирован/);
  click(btn());
  await waitFor(() => /разблокирован/.test(p.d.getElementById('a-msg').textContent));
  p.close();
});

test('смена роли отправляет setRole и обновляет список', async () => {
  const p = await adminPage();
  const s = p.d.querySelector('tr[data-id="e1"] select[data-act=role]'); s.value = 'admin'; s.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await waitFor(() => /Роль изменена/.test(p.d.getElementById('a-msg').textContent));
  assert.deepEqual(adminCalls(p).at(-1), { action: 'setRole', id: 'e1', role: 'admin' });
  p.close();
});

test('временный пароль: подтверждение, затем пароль показан; отказ — ничего не меняется', async () => {
  const p = await adminPage(); let ok = false; p.w.confirm = () => ok;
  const b = () => p.d.querySelector('tr[data-id="e1"] button[data-act=temp]');
  click(b()); await p.settle(30); assert.equal(adminCalls(p).length, 0);
  ok = true; click(b());
  await waitFor(() => p.d.getElementById('pw-p'));
  assert.equal(p.d.getElementById('pw-p').textContent, 'Temp-Pass-9');
  p.close();
});

test('письмо для сброса и сброс 2FA вызывают нужные действия', async () => {
  const p = await adminPage(); p.w.confirm = () => true;
  click(p.d.querySelector('tr[data-id="e1"] button[data-act=reset]'));
  await waitFor(() => /Письмо для сброса пароля отправлено на e@x\.kz/.test(p.d.getElementById('a-msg').textContent));
  click(p.d.querySelector('tr[data-id="e1"] button[data-act=mfa]'));
  await waitFor(() => /Двухфакторная защита сброшена/.test(p.d.getElementById('a-msg').textContent));
  assert.deepEqual(adminCalls(p).map((c) => c.action), ['resetPassword', 'resetMfa']);
  p.close();
});

test('хранилище: полоса, предупреждение от 80%, кнопка очистки корзины доступна только если есть старое', async () => {
  let p = await adminPage({ usage: { bytes: 900 * 1048576, files: 5, trash_bytes: 0, trash_docs: 0, old_trash_docs: 0 } });
  await waitFor(() => /Занято/.test(p.d.getElementById('a-store').textContent));
  assert.match(p.d.getElementById('a-store').textContent, /88%/); assert.match(p.d.getElementById('a-store').textContent, /Место почти закончилось/);
  assert.equal(p.d.getElementById('a-purge').disabled, true);
  p.close();
  p = await adminPage();
  await waitFor(() => p.d.getElementById('a-purge'));
  assert.equal(p.d.getElementById('a-purge').disabled, false); assert.doesNotMatch(p.d.getElementById('a-store').textContent, /почти закончилось/);
  p.close();
});

test('хранилище: размер больше лимита не ломает полосу (не больше 100%)', async () => {
  const p = await adminPage({ usage: { bytes: 5 * 1073741824, files: 1, trash_bytes: 0, trash_docs: 0, old_trash_docs: 0 } });
  await waitFor(() => /Занято/.test(p.d.getElementById('a-store').textContent));
  assert.match(p.d.querySelector('#a-store .bar2 i').getAttribute('style'), /width:100%/);
  p.close();
});

test('очистка корзины: подтверждение, вызов purgeTrash(30), итоговое сообщение', async () => {
  const p = await adminPage(); p.w.confirm = () => true;
  await waitFor(() => p.d.getElementById('a-purge'));
  click(p.d.getElementById('a-purge'));
  await waitFor(() => /Удалено документов: 2, файлов: 3/.test(p.d.getElementById('a-pmsg')?.textContent || ''), { msg: 'итог очистки' });
  assert.deepEqual(adminCalls(p).at(-1), { action: 'purgeTrash', days: 30 });
  p.close();
});

test('журнал: подписи событий по-русски, фильтр запрашивает группу, «Показать ещё» скрывается на последней странице', async () => {
  const rows = [{ id: 2, at: '2026-03-02T10:00:00Z', action: 'doc.upload', who_name: 'Иван', who_email: 'i@x.kz', details: { file: 'a.pdf' } }, { id: 1, at: '2026-03-01T10:00:00Z', action: 'auth.login', who_name: 'Иван', who_email: 'i@x.kz', details: null }];
  const p = await adminPage({ audit: rows });
  await waitFor(() => p.d.querySelectorAll('#a-lrows tr').length === 2);
  assert.match(p.d.getElementById('a-lrows').textContent, /Загрузил документ/); assert.match(p.d.getElementById('a-lrows').textContent, /a\.pdf/);
  assert.equal(p.d.getElementById('a-lmore').hidden, true);
  const f = p.d.getElementById('a-lf'); f.value = 'doc.'; f.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await waitFor(() => p.F.calls.some((c) => c.rpc === 'audit_list' && c.args.p_action === 'doc.'));
  p.close();
});

test('журнал: после ошибки загрузки кнопка «Показать ещё» остаётся доступной для повтора', async () => {
  const p = await adminPage({ fake: { rpcs: { session_ok: () => ({ data: true, error: null }), storage_usage: () => ({ data: { bytes: 0, files: 0, trash_bytes: 0, trash_docs: 0, old_trash_docs: 0 }, error: null }), audit_list: () => ({ data: null, error: { message: 'timeout' } }) } } });
  await waitFor(() => /Не удалось загрузить журнал/.test(p.d.getElementById('a-lmsg')?.textContent || ''));
  assert.equal(p.d.getElementById('a-lmore').disabled, false);
  p.close();
});

test('ошибка функции admin-users на списке: сообщение вместо таблицы, без падения', async () => {
  const p = await openPage({
    live: true, hash: 'admin',
    fake: { session: { user: { id: 'a1', email: 'a@x.kz' } }, tables: { profiles: [{ id: 'a1', role: 'admin', active: true, full_name: 'Босс' }] }, rpcs: { session_ok: () => ({ data: true, error: null }) },
      fns: { 'admin-users': () => ({ data: null, error: { message: 'Edge Function returned a non-2xx status code', context: { json: async () => ({ error: 'Доступ только для руководства' }) } } }) } },
  });
  await waitFor(() => /Не удалось загрузить список: Доступ только для руководства/.test(p.d.getElementById('cab').textContent), { msg: 'сообщение об ошибке' });
  p.close();
});

test('вкладка «Сотрудники» недоступна сотруднику без роли admin', async () => {
  const p = await openPage({
    live: true, hash: 'admin',
    fake: { session: { user: { id: 'e1', email: 'e@x.kz' } }, tables: { profiles: [{ id: 'e1', role: 'employee', active: true, full_name: 'Е' }] }, rpcs: { session_ok: () => ({ data: true, error: null }) } },
  });
  await waitFor(() => p.d.getElementById('wk-body'));
  assert.equal(p.d.querySelector('.wktabs button[data-wk=staff]'), null);
  assert.equal(p.d.getElementById('af'), null);
  p.close();
});

test('карточка сотрудника: открывается по имени, показывает действия, «← Все сотрудники» возвращает к списку', async () => {
  const card = { id: 'e1', email: 'e@x.kz', role: 'employee', active: true, counts: { login: 2, upload: 1, view: 3, download: 0, edit: 0, delete: 0, denied: 0 }, per_day: [{ d: '2026-12-10', n: 1 }, { d: '2026-12-11', n: 4 }], top: [], last: { at: new Date().toISOString(), action: 'doc.view' }, device: 'Телефон · Safari, iPhone' };
  const ev = [{ id: 2, at: new Date().toISOString(), action: 'doc.view', target: 'd1', details: { file: 'a.pdf' }, actor_id: 'e1', doc_title: EVIL }, { id: 1, at: new Date().toISOString(), action: 'auth.login', details: { device: 'Телефон · Safari, iPhone' }, actor_id: 'e1' }];
  const p = await adminPage({ fake: { rpcs: { session_ok: () => ({ data: true, error: null }), storage_usage: () => ({ data: { bytes: 0, files: 0, trash_bytes: 0, trash_docs: 0, old_trash_docs: 0 }, error: null }), audit_list: () => ({ data: [], error: null }), user_card: () => ({ data: card, error: null }), user_events: () => ({ data: ev, error: null }) } } });
  click(p.d.querySelector('button[data-open="e1"]'));
  await waitFor(() => p.d.querySelectorAll('#a-ufeed .uev li').length === 2, { msg: 'лента' });
  assert.equal(p.d.getElementById('a-list').hidden, true);
  assert.match(p.d.getElementById('a-ufeed').textContent, /Открыл документ/); assert.match(p.d.getElementById('a-ufeed').textContent, /Safari, iPhone/);
  await waitFor(() => /Сейчас в кабинете/.test(p.d.getElementById('a-uon')?.textContent || ''));
  assert.equal(p.d.querySelector('img[src="x"]'), null);
  assert.ok(p.F.calls.some((c) => c.rpc === 'user_events' && c.args.p_user === 'e1'));
  click(p.d.getElementById('a-back'));
  assert.equal(p.d.getElementById('a-list').hidden, false);
  assert.deepEqual(p.errors, []);
  p.close();
});
