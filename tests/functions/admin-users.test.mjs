
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { S, reset, env, login, handlerOf, call, json } from './helpers.mjs';

let h;
const A = 'admin1', E = 'emp1';
beforeEach(async () => { reset(); env(); h = await handlerOf('admin-users/index.ts'); });
const admin = (o) => login(A, { role: 'admin', ...o });
const act = async (body, token) => json(await call(h, body, token));

test('CORS: OPTIONS отвечает без проверки токена; GET запрещён', async () => {
  const o = await h(new Request('http://f/', { method: 'OPTIONS' }));
  assert.equal(o.status, 200); assert.ok(o.headers.get('access-control-allow-origin'));
  const g = await call(h, null, null, { method: 'GET' });
  assert.equal(g.status, 405);
});

test('авторизация: без токена, с чужим токеном, не админ, заблокированный админ — отказ', async () => {
  assert.equal((await act({ action: 'list' }, null)).status, 401);
  assert.equal((await act({ action: 'list' }, 'garbage')).status, 401);
  assert.equal((await act({ action: 'list' }, login(E, { role: 'employee' }))).status, 403);
  assert.equal((await act({ action: 'list' }, login('c1', { role: 'client' }))).status, 403);
  assert.equal((await act({ action: 'list' }, admin({ active: false }))).status, 403);
});

test('авторизация: токен без профиля в базе — отказ', async () => {
  const t = admin(); S.tables.profiles = [];
  assert.equal((await act({ action: 'list' }, t)).status, 403);
});

test('сессия: вход с другого устройства (current_session ≠ session_id токена) — 401', async () => {
  const t = admin(); S.tables.profiles[0].current_session = 'other';
  assert.equal((await act({ action: 'list' }, t)).status, 401);
});

test('2FA: при REQUIRE_MFA=true токен aal1 отклоняется, aal2 принимается', async () => {
  env({ REQUIRE_MFA: 'true' });
  assert.equal((await act({ action: 'list' }, admin({ aal: 'aal1' }))).status, 403);
  assert.equal((await act({ action: 'list' }, admin({ aal: 'aal2' }))).status, 200);
});

test('неверное тело запроса и неизвестное действие', async () => {
  const t = admin();
  assert.equal((await json(await call(h, null, t, { raw: '{не json' }))).status, 400);
  assert.equal((await act({ action: 'dropEverything' }, t)).status, 400);
  assert.equal((await act({}, t)).status, 400);
});

test('list: только сотрудники и админы, с email и последним входом', async () => {
  const t = admin();
  S.tables.profiles.push({ id: E, role: 'employee', active: true, full_name: 'Е' }, { id: 'c1', role: 'client', active: true });
  S.authUsers.push({ id: A, email: 'a@x.kz', last_sign_in_at: 'T' }, { id: E, email: 'e@x.kz' });
  const r = await act({ action: 'list' }, t);
  assert.equal(r.me, A);
  assert.deepEqual(r.users.map((u) => u.id).sort(), [A, E].sort());
  assert.equal(r.users.find((u) => u.id === A).email, 'a@x.kz');
});

test('create: ошибки проверки данных (email, имя, роль) возвращают 400 и ничего не создают', async () => {
  const t = admin();
  for (const b of [{ email: 'плохой', full_name: 'А' }, { email: 'a@b.kz', full_name: '' }, { email: 'a@b.kz', full_name: 'А', role: 'client' }]) {
    assert.equal((await act({ action: 'create', ...b }, t)).status, 400);
  }
  assert.equal(S.authUsers.length, 0);
});

test('create (пароль): создаёт аккаунт, ставит роль, возвращает временный пароль, пишет журнал', async () => {
  const t = admin();
  const r = await act({ action: 'create', email: 'Ivan@X.kz', full_name: 'Иван', role: 'employee', mode: 'password' }, t);
  assert.equal(r.status, 200); assert.ok(r.tempPassword && r.tempPassword.length >= 8);
  const call1 = S.calls.find((c) => c[0] === 'createUser')[1];
  assert.equal(call1.email, 'ivan@x.kz'); assert.equal(call1.email_confirm, true); assert.equal(call1.user_metadata.must_change_password, true);
  assert.equal(S.tables.profiles.find((p) => p.id === r.id).role, 'employee');
  assert.ok(S.tables.audit_log.some((l) => l.action === 'user.create' && l.target === r.id));
});

test('create (пароль): свой пароль — длина 8…72', async () => {
  const t = admin();
  const short = await act({ action: 'create', email: 'a@b.kz', full_name: 'А', mode: 'password', password: '1234567' }, t);
  assert.equal(short.status, 400);
  const long = await act({ action: 'create', email: 'a@b.kz', full_name: 'А', mode: 'password', password: 'x'.repeat(73) }, t);
  assert.equal(long.status, 400);
  const ok = await act({ action: 'create', email: 'a@b.kz', full_name: 'А', mode: 'password', password: 'x'.repeat(72) }, t);
  assert.equal(ok.status, 200); assert.equal(ok.tempPassword, 'x'.repeat(72));
});

test('create (приглашение): письмо с redirect на SITE_URL, пароль не возвращается', async () => {
  const t = admin();
  const r = await act({ action: 'create', email: 'n@x.kz', full_name: 'Н' }, t);
  assert.equal(r.status, 200); assert.equal(r.tempPassword, undefined);
  assert.equal(S.calls.find((c) => c[0] === 'invite')[2].redirectTo, 'https://site.kz/');
});

test('create: если аккаунт с таким email уже есть — повышает существующий до сотрудника, без временного пароля', async () => {
  const t = admin();
  S.authUsers.push({ id: 'exist', email: 'old@x.kz' });
  S.tables.profiles.push({ id: 'exist', role: 'client', active: true });
  const r = await act({ action: 'create', email: 'OLD@x.kz', full_name: 'Старый', mode: 'password' }, t);
  assert.equal(r.status, 200); assert.equal(r.id, 'exist'); assert.equal(r.tempPassword, undefined);
  assert.equal(S.tables.profiles.find((p) => p.id === 'exist').role, 'employee');
});

test('create: ошибка Supabase при приглашении → 400 с понятным текстом', async () => {
  S.failNext.invite = 'rate limit exceeded';
  const r = await act({ action: 'create', email: 'n@x.kz', full_name: 'Н' }, admin());
  assert.equal(r.status, 400); assert.match(r.error, /приглашение/);
});

test('create: повторное «создание» единственного админа как employee не должно его понижать', async () => {
  const t = admin();
  S.authUsers.push({ id: A, email: 'a@x.kz' });
  S.upsertGuard = (ex, p) => (ex?.role === 'admin' && p.role !== 'admin' ? 'Нельзя убрать или заблокировать последнего администратора' : null);
  const r = await act({ action: 'create', email: 'a@x.kz', full_name: 'Я', role: 'employee', mode: 'password' }, t);
  assert.equal(r.status, 400, 'ожидали понятный отказ 400, получили ' + r.status);
});

test('setRole: неверная роль; последнего админа понизить нельзя; можно при втором админе', async () => {
  const t = admin();
  assert.equal((await act({ action: 'setRole', id: A, role: 'client' }, t)).status, 400);
  const r = await act({ action: 'setRole', id: A, role: 'employee' }, t);
  assert.equal(r.status, 400); assert.match(r.error, /последнего администратора/);
  S.tables.profiles.push({ id: 'adm2', role: 'admin', active: true });
  assert.equal((await act({ action: 'setRole', id: A, role: 'employee' }, t)).status, 200);
});

test('setRole: несуществующий id не должен «успешно» менять роль', async () => {
  const r = await act({ action: 'setRole', id: 'нет-такого', role: 'employee' }, admin());
  assert.notEqual(r.status, 200);
});

test('setActive: нельзя заблокировать себя и последнего админа; блокировка банит в Auth и пишет журнал', async () => {
  const t = admin();
  assert.match((await act({ action: 'setActive', id: A, active: false }, t)).error, /самого себя/);
  S.tables.profiles.push({ id: E, role: 'employee', active: true });
  const r = await act({ action: 'setActive', id: E, active: false }, t);
  assert.equal(r.status, 200);
  assert.equal(S.tables.profiles.find((p) => p.id === E).active, false);
  assert.equal(S.calls.find((c) => c[0] === 'updateUserById')[2].ban_duration, '876000h');
  assert.ok(S.tables.audit_log.some((l) => l.action === 'user.block'));
  await act({ action: 'setActive', id: E, active: true }, t);
  assert.equal(S.calls.filter((c) => c[0] === 'updateUserById').at(-1)[2].ban_duration, 'none');
});

test('setActive: «active» принимается только как строгое true (строка "true" = блокировка)', async () => {
  const t = admin(); S.tables.profiles.push({ id: E, role: 'employee', active: true });
  await act({ action: 'setActive', id: E, active: 'true' }, t);
  assert.equal(S.tables.profiles.find((p) => p.id === E).active, false);
});

test('resetPassword: требует email, нормализует регистр, пишет журнал', async () => {
  const t = admin();
  assert.equal((await act({ action: 'resetPassword' }, t)).status, 400);
  assert.equal((await act({ action: 'resetPassword', email: ' E@X.kz ' }, t)).status, 200);
  assert.equal(S.calls.find((c) => c[0] === 'resetPasswordForEmail')[1], 'e@x.kz');
});

test('setTempPassword: выдаёт пароль, пишет журнал; без id — 400; не пишет сам пароль в журнал', async () => {
  const t = admin();
  assert.equal((await act({ action: 'setTempPassword' }, t)).status, 400);
  const r = await act({ action: 'setTempPassword', id: E }, t);
  assert.equal(r.status, 200); assert.ok(r.tempPassword);
  assert.ok(!JSON.stringify(S.tables.audit_log).includes(r.tempPassword), 'пароль попал в журнал');
});

test('resetMfa: удаляет все факторы сотрудника', async () => {
  const t = admin(); S.factors = { [E]: [{ id: 'f1' }, { id: 'f2' }] };
  assert.equal((await act({ action: 'resetMfa', id: E }, t)).status, 200);
  assert.equal(S.calls.filter((c) => c[0] === 'deleteFactor').length, 2);
  assert.equal((await act({ action: 'resetMfa' }, t)).status, 400);
});

test('purgeTrash: удаляет файлы и записи только старше N дней (минимум 7), живые не трогает', async () => {
  const t = admin(); const day = 86400000;
  const ago = (d) => new Date(Date.now() - d * day).toISOString();
  S.tables.documents.push(
    { id: 'old', title: 'Старый', deleted_at: ago(40) }, { id: 'new', title: 'Свежий', deleted_at: ago(10) }, { id: 'live', title: 'Живой', deleted_at: null });
  S.tables.document_versions.push({ id: 'v1', document_id: 'old', storage_path: 'v1/a.pdf' }, { id: 'v2', document_id: 'new', storage_path: 'v2/a.pdf' });
  S.files = { 'v1/a.pdf': new Uint8Array(1), 'v2/a.pdf': new Uint8Array(1) };
  const r = await act({ action: 'purgeTrash', days: 30 }, t);
  assert.deepEqual([r.docs, r.files], [1, 1]);
  assert.deepEqual(S.tables.documents.map((d) => d.id).sort(), ['live', 'new']);
  assert.ok(!('v1/a.pdf' in S.files) && 'v2/a.pdf' in S.files);
  // days меньше 7 → 7: свежее (10 дней) удаляется, а удалённое 3 дня назад — нет
  S.tables.documents.push({ id: 'd3', title: 'Три дня', deleted_at: ago(3) });
  const r2 = await act({ action: 'purgeTrash', days: 0 }, t);   // 0 → «||30»
  assert.equal(r2.docs, 0);
  const r3 = await act({ action: 'purgeTrash', days: 1 }, t);   // 1 → 7
  assert.equal(r3.docs, 1);
  assert.ok(S.tables.documents.some((d) => d.id === 'd3'));
});

test('purgeTrash: ошибка удаления файлов останавливает операцию и не удаляет запись', async () => {
  const t = admin();
  S.tables.documents.push({ id: 'old', title: 'X', deleted_at: new Date(Date.now() - 40 * 86400000).toISOString() });
  S.tables.document_versions.push({ id: 'v1', document_id: 'old', storage_path: 'v1/a.pdf' });
  S.failNext.remove = 'storage down';
  const r = await act({ action: 'purgeTrash' }, t);
  assert.equal(r.status, 400);
  assert.ok(S.tables.documents.some((d) => d.id === 'old'));
});

test('внутренняя ошибка не раскрывает подробностей клиенту (500 с общим текстом)', async () => {
  const t = admin(); S.failNext['profiles.upsert'] = 'duplicate key value violates unique constraint "secret_idx"';
  S.authUsers.push({ id: 'x', email: 'n@x.kz' });
  const r = await act({ action: 'create', email: 'n@x.kz', full_name: 'Н', mode: 'password' }, t);
  assert.ok(!JSON.stringify(r).includes('secret_idx'));
});
