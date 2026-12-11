// Права доступа (RLS), роли, сессии, журнал — на настоящем Postgres.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { migratedDb, as, addUser } from './harness.mjs';

const ADMIN = '00000000-0000-0000-0000-0000000000a1';
const EMP = '00000000-0000-0000-0000-0000000000e1';
const EMP2 = '00000000-0000-0000-0000-0000000000e2';
const CLIENT = '00000000-0000-0000-0000-0000000000c1';
const CLIENT2 = '00000000-0000-0000-0000-0000000000c2';
const FIRED = '00000000-0000-0000-0000-0000000000f1';
const admin = { sub: ADMIN }, emp = { sub: EMP }, emp2 = { sub: EMP2 }, cli = { sub: CLIENT }, cli2 = { sub: CLIENT2 };
const rejects = (p, re) => assert.rejects(p, re);
// «Закрыто»: запрос либо отклонён (права/RLS), либо ничего не вернул и не изменил.
const blocked = async (p, msg) => {
  try { const r = await p; assert.equal(r.rows.length, 0, msg); } catch (e) { if (e.code === 'ERR_ASSERTION') throw e; assert.match(e.message, /permission denied|row-level security|Нет доступа|Только для/, msg); }
};
let db;

before(async () => {
  db = await migratedDb();
  await addUser(db, ADMIN, 'admin@x.kz', 'admin');
  await addUser(db, EMP, 'emp@x.kz', 'employee');
  await addUser(db, EMP2, 'emp2@x.kz', 'employee');
  await addUser(db, CLIENT, 'c1@x.kz');
  await addUser(db, CLIENT2, 'c2@x.kz');
  await addUser(db, FIRED, 'fired@x.kz', 'employee');
  await db.query(`update public.profiles set active=false where id=$1`, [FIRED]);
  await db.query(`insert into public.documents (id, doc_type, title, created_by) values
    ('11111111-1111-1111-1111-111111111111','contract','Договор №1',$1)`, [EMP]);
  await db.query(`insert into public.objects (name) values ('Объект А')`);
});

test('профиль создаётся автоматически при появлении пользователя, роль по умолчанию client', async () => {
  const r = await db.query(`select role, active from public.profiles where id=$1`, [CLIENT]);
  assert.deepEqual(r.rows[0], { role: 'client', active: true });
});

test('анонимный посетитель ничего не читает', async () => {
  for (const t of ['profiles', 'requests', 'documents', 'objects', 'document_versions', 'document_chunks', 'audit_log']) {
    await blocked(as(db, null, `select * from public.${t}`), `anon читает ${t}`);
  }
});

test('заявка: анонимный посетитель может оставить только со статусом new и без чужого user_id', async () => {
  await as(db, null, `insert into public.requests (name, phone) values ('Иван','+77001112233')`);
  await rejects(as(db, null, `insert into public.requests (name, phone, status) values ('Иван','+77001112233','done')`), /row-level security/);
  await rejects(as(db, null, `insert into public.requests (name, phone, user_id) values ('Иван','+77001112233','${CLIENT}')`), /row-level security/);
});

test('заявка: ограничения длины полей', async () => {
  await rejects(as(db, null, `insert into public.requests (name, phone) values ('','+77001112233')`), /check/);
  await rejects(as(db, null, `insert into public.requests (name, phone) values ('Иван','123')`), /check/);
  await rejects(as(db, null, `insert into public.requests (name, phone, message) values ('Иван','+77001112233', repeat('x', 2001))`), /check/);
  await rejects(as(db, null, `insert into public.requests (name, phone, service) values ('Иван','+77001112233', repeat('x', 121))`), /check/);
});

test('заявка: клиент видит только свои, не может менять статус', async () => {
  await as(db, cli, `insert into public.requests (name, phone, user_id) values ('Клиент1','+77001112233','${CLIENT}')`);
  await as(db, cli2, `insert into public.requests (name, phone, user_id) values ('Клиент2','+77001112233','${CLIENT2}')`);
  const mine = await as(db, cli, `select name from public.requests`);
  assert.deepEqual(mine.rows.map((r) => r.name), ['Клиент1']);
  await blocked(as(db, cli, `update public.requests set status='done' returning id`), 'клиент сменил статус заявки');
  await blocked(as(db, cli, `delete from public.requests returning id`), 'клиент удалил заявку');
  assert.equal((await db.query(`select count(*)::int n from public.requests where status<>'new'`)).rows[0].n, 0);
});

test('профиль: свой видно, чужой нет; менять можно только имя и телефон', async () => {
  const r = await as(db, cli, `select id from public.profiles`);
  assert.deepEqual(r.rows.map((x) => x.id), [CLIENT]);
  await as(db, cli, `update public.profiles set full_name='Новое имя', phone='123' where id='${CLIENT}'`);
  await rejects(as(db, cli, `update public.profiles set role='admin' where id='${CLIENT}'`), /permission denied/);
  await rejects(as(db, cli, `update public.profiles set active=true where id='${CLIENT}'`), /permission denied/);
  await rejects(as(db, cli, `update public.profiles set current_session=gen_random_uuid() where id='${CLIENT}'`), /permission denied/);
});

test('профиль: чужой профиль через update не меняется', async () => {
  const r = await as(db, cli, `update public.profiles set full_name='ХАК' where id='${CLIENT2}' returning id`);
  assert.equal(r.rows.length, 0);
});

test('клиент не видит документы, объекты, журнал и не может вызвать функции документов', async () => {
  assert.equal((await as(db, cli, `select id from public.documents`)).rows.length, 0);
  assert.equal((await as(db, cli, `select * from public.objects`)).rows.length, 0);
  assert.equal((await as(db, cli, `select * from public.audit_log`)).rows.length, 0);
  await rejects(as(db, cli, `select public.delete_document('11111111-1111-1111-1111-111111111111')`), /Нет доступа/);
  await rejects(as(db, cli, `select * from public.suggest_documents('д')`), /Только для сотрудников/);
  await rejects(as(db, cli, `select * from public.audit_list()`), /Только для руководства/);
  await rejects(as(db, cli, `select public.storage_usage()`), /Только для руководства/);
});

test('сотрудник видит документы и объекты; уволенный (active=false) — нет', async () => {
  assert.equal((await as(db, emp, `select id from public.documents`)).rows.length, 1);
  assert.equal((await as(db, emp, `select * from public.objects`)).rows.length, 1);
  assert.equal((await as(db, { sub: FIRED }, `select id from public.documents`)).rows.length, 0);
  await rejects(as(db, { sub: FIRED }, `select * from public.suggest_documents('д')`), /Только для сотрудников/);
});

test('2FA: сессия aal1 не открывает данные сотрудника (миграция 016 — финальное состояние)', async () => {
  assert.equal((await as(db, { sub: EMP, aal: 'aal1' }, `select id from public.documents`)).rows.length, 0);
  assert.equal((await as(db, { sub: EMP, aal: undefined }, `select id from public.documents`)).rows.length, 0);
});

test('один вход на аккаунт: чужая сессия теряет доступ после claim_session', async () => {
  const S1 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', S2 = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2';
  await as(db, { sub: EMP2, session_id: S1 }, `select public.claim_session()`);
  assert.equal((await as(db, { sub: EMP2, session_id: S1 }, `select id from public.documents`)).rows.length, 1);
  assert.equal((await as(db, { sub: EMP2, session_id: S2 }, `select id from public.documents`)).rows.length, 0, 'старое устройство должно быть выкинуто');
  await as(db, { sub: EMP2, session_id: S2 }, `select public.claim_session()`);
  assert.equal((await as(db, { sub: EMP2, session_id: S1 }, `select id from public.documents`)).rows.length, 0);
  assert.equal((await as(db, { sub: EMP2, session_id: S2 }, `select id from public.documents`)).rows.length, 1);
  await db.query(`update public.profiles set current_session=null where id=$1`, [EMP2]);
});

test('объекты: создаёт и правит только руководство', async () => {
  await rejects(as(db, emp, `insert into public.objects (name) values ('Хак')`), /row-level security/);
  await as(db, admin, `insert into public.objects (name) values ('Объект Б')`);
  const r = await as(db, emp, `update public.objects set name='Взлом' returning id`);
  assert.equal(r.rows.length, 0);
  await rejects(as(db, admin, `insert into public.objects (name) values ('объект б')`), /unique|duplicate/, 'имена без учёта регистра уникальны');
});

test('документ: сотрудник правит только разрешённые колонки', async () => {
  const id = '11111111-1111-1111-1111-111111111111';
  await as(db, emp, `update public.documents set title='Договор №1 (ред.)' where id='${id}'`);
  await as(db, admin, `update public.documents set amount=1500.5, signed=true where id='${id}'`);
  await rejects(as(db, emp, `update public.documents set created_by='${EMP2}' where id='${id}'`), /permission denied/);
  await rejects(as(db, emp, `update public.documents set deleted_at=now() where id='${id}'`), /permission denied/);
  await rejects(as(db, emp, `update public.documents set current_version_id=null where id='${id}'`), /permission denied/);
  await rejects(as(db, emp, `delete from public.documents where id='${id}'`), /permission denied/);
});

test('документ: проверки значений (сумма, статус, тип)', async () => {
  const id = '11111111-1111-1111-1111-111111111111';
  await rejects(as(db, admin, `update public.documents set amount=-1 where id='${id}'`), /documents_amount_check/);
  await rejects(as(db, admin, `update public.documents set amount=100000000000 where id='${id}'`), /documents_amount_check/);
  await rejects(as(db, admin, `update public.documents set status='bogus' where id='${id}'`), /documents_status_check/);
  await rejects(as(db, emp, `update public.documents set doc_type='bogus' where id='${id}'`), /documents_doc_type_check/);
});

test('правка документа попадает в журнал с «было/стало»', async () => {
  const id = '11111111-1111-1111-1111-111111111111';
  await as(db, emp, `update public.documents set doc_number='77' where id='${id}'`);
  const r = await db.query(`select details from public.audit_log where target=$1 and action='doc.edit' order by id desc limit 1`, [id]);
  assert.deepEqual(r.rows[0].details.changes.doc_number, { from: null, to: '77' });
});

test('привязка к договору: только договор-родитель, договор не привязывается, смена раздела у договора с детьми запрещена', async () => {
  const P = '11111111-1111-1111-1111-111111111111', K = '22222222-2222-2222-2222-222222222222';
  await db.query(`insert into public.documents (id, doc_type, title, created_by) values ($1,'act','Акт 1',$2)`, [K, EMP]);
  await as(db, emp, `update public.documents set parent_id='${P}' where id='${K}'`);
  await rejects(as(db, emp, `update public.documents set parent_id='${K}' where id='${P}'`), /Договор не привязывается/);
  await rejects(as(db, emp, `update public.documents set parent_id='${K}' where id='${K}'`), /только к действующему договору/);
  await rejects(as(db, emp, `update public.documents set doc_type='act' where id='${P}'`), /связанные документы/);
  await rejects(as(db, emp, `update public.documents set doc_type='contract' where id='${K}'`), /Договор не привязывается/);
  await as(db, emp, `update public.documents set parent_id=null where id='${K}'`);
});

test('привязка к удалённому договору запрещена', async () => {
  const D = '33333333-3333-3333-3333-333333333333', K = '22222222-2222-2222-2222-222222222222';
  await db.query(`insert into public.documents (id, doc_type, title, deleted_at) values ($1,'contract','Удалён', now())`, [D]);
  await rejects(as(db, admin, `update public.documents set parent_id='${D}' where id='${K}'`), /только к действующему договору/);
});

test('корзина: сотрудник не удаляет даже свой документ (миграция 024); удалённое видит только руководство', async () => {
  const MINE = '44444444-4444-4444-4444-444444444444';
  await db.query(`insert into public.documents (id, doc_type, title, created_by) values ($1,'act','Моё',$2)`, [MINE, EMP2]);
  await rejects(as(db, emp, `select public.delete_document('${MINE}')`), /только руководство/);
  await rejects(as(db, emp2, `select public.delete_document('${MINE}')`), /только руководство/, 'и свой тоже');
  await as(db, admin, `select public.delete_document('${MINE}')`);
  assert.equal((await as(db, emp, `select id from public.documents where id='${MINE}'`)).rows.length, 0, 'сотрудник не видит удалённое');
  assert.equal((await as(db, admin, `select id from public.documents where id='${MINE}'`)).rows.length, 1, 'руководство видит корзину');
  await rejects(as(db, emp2, `select public.restore_document('${MINE}')`), /только руководство/);
  await as(db, admin, `select public.restore_document('${MINE}')`);
  assert.equal((await as(db, emp, `select id from public.documents where id='${MINE}'`)).rows.length, 1);
});

test('сотрудник: сумма скрыта, статус/срок/подпись/оплату/сумму не меняет; руководство — может (миграция 024)', async () => {
  const id = '11111111-1111-1111-1111-111111111111';
  await as(db, admin, `update public.documents set amount=250000 where id='${id}'`);
  await rejects(as(db, emp, `select amount from public.documents where id='${id}'`), /permission denied/);
  await rejects(as(db, emp, `select * from public.documents`), /permission denied/);
  assert.equal((await as(db, emp, `select * from public.doc_amounts(array['${id}']::uuid[])`)).rows.length, 0, 'сотруднику суммы не отдаются');
  assert.equal(Number((await as(db, admin, `select amount from public.doc_amounts(array['${id}']::uuid[])`)).rows[0].amount), 250000);
  await rejects(as(db, emp, `update public.documents set amount=1 where id='${id}'`), /Сумму меняет только руководство/);
  await rejects(as(db, emp, `update public.documents set status='closed' where id='${id}'`), /Статус и срок/);
  await rejects(as(db, emp, `update public.documents set valid_until='2030-01-01' where id='${id}'`), /Статус и срок/);
  await rejects(as(db, emp, `update public.documents set signed=not signed where id='${id}'`), /Подписан/);
  await rejects(as(db, emp, `update public.documents set paid=not paid where id='${id}'`), /Оплачен/);
  await as(db, emp, `update public.documents set doc_number='А-1', signed=signed where id='${id}'`);
  await as(db, admin, `update public.documents set status='active', signed=true where id='${id}'`);
});

test('нельзя удалить уже удалённый или несуществующий документ', async () => {
  await rejects(as(db, admin, `select public.delete_document('${'99999999-9999-9999-9999-999999999999'}')`), /не найден/);
  await rejects(as(db, admin, `select public.restore_document('11111111-1111-1111-1111-111111111111')`), /не найден в корзине/);
});

test('последнего администратора нельзя понизить, заблокировать или удалить (триггер)', async () => {
  await rejects(db.query(`update public.profiles set role='employee' where id=$1`, [ADMIN]), /последнего администратора/);
  await rejects(db.query(`update public.profiles set active=false where id=$1`, [ADMIN]), /последнего администратора/);
  await rejects(db.query(`delete from public.profiles where id=$1`, [ADMIN]), /последнего администратора/);
  await rejects(db.query(`delete from auth.users where id=$1`, [ADMIN]), /последнего администратора/);
});

test('если админов двое — одного можно понизить', async () => {
  const A2 = '00000000-0000-0000-0000-0000000000a2';
  await addUser(db, A2, 'a2@x.kz', 'admin');
  await db.query(`update public.profiles set role='employee' where id=$1`, [A2]);
  const r = await db.query(`select role from public.profiles where id=$1`, [A2]);
  assert.equal(r.rows[0].role, 'employee');
});

test('журнал: читает только руководство, записи нельзя менять и стирать даже сервисным ключом', async () => {
  await db.query(`insert into public.audit_log (user_id, action) values ($1,'test.x')`, [ADMIN]);
  assert.equal((await as(db, emp, `select * from public.audit_log`)).rows.length, 0);
  assert.ok((await as(db, admin, `select * from public.audit_log`)).rows.length > 0);
  await rejects(as(db, admin, `insert into public.audit_log (action) values ('forged')`), /permission denied/);
  await rejects(as(db, admin, `update public.audit_log set action='x'`), /permission denied/);
  await rejects(as(db, admin, `delete from public.audit_log`), /permission denied/);
  await rejects(as(db, { role: 'service_role', sub: ADMIN }, `update public.audit_log set action='x'`), /нельзя изменять/);
  await rejects(as(db, { role: 'service_role', sub: ADMIN }, `delete from public.audit_log`), /нельзя изменять/);
  await rejects(db.query(`truncate public.audit_log`), /нельзя изменять/);
});

test('log_event: пишет только допустимые события и только от сотрудника', async () => {
  await as(db, emp, `select public.log_event('auth.login')`);
  await rejects(as(db, emp, `select public.log_event('doc.delete')`), /Неизвестное событие/);
  const before = (await db.query(`select count(*)::int n from public.audit_log`)).rows[0].n;
  await as(db, cli, `select public.log_event('auth.login')`);   // клиент: молча ничего
  assert.equal((await db.query(`select count(*)::int n from public.audit_log`)).rows[0].n, before);
});

test('audit_list: пагинация и фильтр по действию, лимит ограничен', async () => {
  const r = await as(db, admin, `select * from public.audit_list(1)`);
  assert.equal(r.rows.length, 1);
  const f = await as(db, admin, `select * from public.audit_list(50, null, 'auth.')`);
  assert.ok(f.rows.length >= 1 && f.rows.every((x) => x.action.startsWith('auth.')));
  const neg = await as(db, admin, `select * from public.audit_list(-5)`);
  assert.equal(neg.rows.length, 1, 'отрицательный лимит приводится к 1');
});

test('служебные функции недоступны извне: write_audit, purge_trash, anon не вызывает ничего', async () => {
  await rejects(as(db, emp, `select public.write_audit('x','y')`), /permission denied/);
  await rejects(as(db, admin, `select public.purge_trash()`), /permission denied/);
  for (const f of ['upload_document(null,null,null,null,null,gen_random_uuid(),null,null,null,null,null,null)',
    'delete_document(gen_random_uuid())', 'restore_document(gen_random_uuid())', 'make_current_version(gen_random_uuid())',
    "suggest_documents('a')", "search_documents('a')", 'storage_usage()', 'audit_list()', "doc_history(gen_random_uuid())"]) {
    await rejects(as(db, null, `select * from public.${f}`), /permission denied|Нет доступа/, `anon вызвал ${f}`);
  }
  // безобидные: для анонима всегда «нет»
  assert.equal((await as(db, null, `select public.is_staff() v`)).rows[0].v, false);
  assert.equal((await as(db, null, `select public.is_admin() v`)).rows[0].v, false);
});

test('storage: сотрудник кладёт и читает файлы только в бакет documents; клиент — нет', async () => {
  await as(db, emp, `insert into storage.objects (bucket_id, name) values ('documents','v1/a.pdf')`);
  await rejects(as(db, emp, `insert into storage.objects (bucket_id, name) values ('other','v1/a.pdf')`), /row-level security/);
  await rejects(as(db, cli, `insert into storage.objects (bucket_id, name) values ('documents','v2/a.pdf')`), /row-level security/);
  assert.equal((await as(db, cli, `select * from storage.objects`)).rows.length, 0);
  assert.equal((await as(db, emp, `select * from storage.objects`)).rows.length, 1);
  await rejects(as(db, emp, `delete from storage.objects`), /permission denied/);
  await rejects(as(db, emp, `update storage.objects set name='x'`), /permission denied/);
});

test('storage: бакет закрытый, лимит 50 МБ', async () => {
  const r = await db.query(`select public, file_size_limit from storage.buckets where id='documents'`);
  assert.deepEqual(r.rows[0], { public: false, file_size_limit: 52428800 });
});

test('все таблицы public защищены RLS', async () => {
  const r = await db.query(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and c.relkind='r' and not c.relrowsecurity`);
  assert.deepEqual(r.rows, []);
});

test('все SECURITY DEFINER функции закрепляют search_path (защита от подмены схемы)', async () => {
  const r = await db.query(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.prosecdef and not coalesce(p.proconfig::text,'') like '%search_path%'`);
  assert.deepEqual(r.rows, []);
});

test('миграция 004 при выключенной автовыдаче прав: аноним всё равно может оставить заявку с сайта', async () => {
  const strict = await migratedDb(99, { autoGrant: false });
  await as(strict, null, `insert into public.requests (name, phone) values ('Иван','+77001112233')`);
});

test('карточка сотрудника (025): устройство входа, лента и сводка — только руководству', async () => {
  const D = '11111111-1111-1111-1111-111111111111';
  await as(db, emp, `select public.log_event('auth.login', '{"device":"Компьютер · Chrome, Windows","x":"лишнее"}'::jsonb)`);
  await as(db, emp, `select public.log_event('doc.denied', $1::jsonb)`, [JSON.stringify({ what: 'удаление', doc: D, evil: 1 })]);
  await rejects(as(db, emp, `select public.log_event('doc.delete', null)`), /Неизвестное событие/);
  const last = await db.query(`select action, target, details from public.audit_log where user_id=$1 order by id desc limit 2`, [EMP]);
  assert.deepEqual(last.rows[0], { action: 'doc.denied', target: D, details: { what: 'удаление' } });
  assert.deepEqual(last.rows[1].details, { device: 'Компьютер · Chrome, Windows' }, 'лишние поля не пишутся');
  await rejects(as(db, emp, `select public.user_card('${EMP}', 30)`), /Только для руководства/);
  await rejects(as(db, emp, `select * from public.user_events('${EMP2}')`), /Только для руководства/);
  const c = (await as(db, admin, `select public.user_card('${EMP}', 30) c`)).rows[0].c;
  assert.equal(c.email, 'emp@x.kz'); assert.equal(c.device, 'Компьютер · Chrome, Windows');
  assert.ok(c.counts.login >= 1); assert.equal(c.counts.denied, 1); assert.equal(c.per_day.length, 30);
  const all = (await as(db, admin, `select action, doc_title from public.user_events('${EMP}')`)).rows;
  assert.ok(all.some((r) => r.action === 'doc.denied' && String(r.doc_title).startsWith('Договор №1')));
  const auth = (await as(db, admin, `select action from public.user_events('${EMP}', 50, null, 'auth')`)).rows;
  assert.ok(auth.length && auth.every((r) => r.action.startsWith('auth.')));
  const none = (await as(db, admin, `select 1 from public.user_events('${EMP}', 50, null, null, null, 'нет-такого%_')`)).rows;
  assert.equal(none.length, 0);
});
