// Загрузка, версии, поиск, подсказки, история, корзина — функции базы.
import test, { before } from 'node:test';
import assert from 'node:assert/strict';
import { migratedDb, as, addUser, MIGRATIONS } from './harness.mjs';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const ADMIN = '00000000-0000-0000-0000-0000000000a1', EMP = '00000000-0000-0000-0000-0000000000e1', CLI = '00000000-0000-0000-0000-0000000000c1';
const admin = { sub: ADMIN }, emp = { sub: EMP };
const V = (n) => `bbbbbbbb-bbbb-bbbb-bbbb-${String(n).padStart(12, '0')}`;
const rejects = (p, re) => assert.rejects(p, re);
let db;
const upload = (who, { doc = null, type = 'contract', title = 'Договор', v, name = 'a.pdf', path, size = 100, comment = null }) =>
  as(db, who, `select public.upload_document($1,null,null,$2,$3,$4,$5,$6,'application/pdf',$7,'sha',$8) id`,
    [doc, type, title, v, path ?? `${v}/${name}`, name, size, comment]);

before(async () => {
  db = await migratedDb();
  await addUser(db, ADMIN, 'admin@x.kz', 'admin');
  await addUser(db, EMP, 'emp@x.kz', 'employee');
  await addUser(db, CLI, 'c@x.kz');
  await seedSearch();
});

test('загрузка: создаёт документ и версию 1, ставит текущую, пишет в журнал', async () => {
  const r = await upload(emp, { title: 'Договор с ТОО Вектор', v: V(1) });
  const d = r.rows[0].id;
  const doc = (await db.query(`select current_version_id, doc_type, created_by from public.documents where id=$1`, [d])).rows[0];
  assert.equal(doc.current_version_id, V(1)); assert.equal(doc.created_by, EMP);
  assert.equal((await db.query(`select version_no from public.document_versions where id=$1`, [V(1)])).rows[0].version_no, 1);
  assert.equal((await db.query(`select count(*)::int n from public.audit_log where action='doc.upload' and target=$1`, [d])).rows[0].n, 1);
});

test('загрузка: новая версия нумеруется по порядку и становится текущей', async () => {
  const d = (await upload(emp, { title: 'Акт', type: 'act', v: V(2) })).rows[0].id;
  await upload(emp, { doc: d, v: V(3), comment: '  правки  ' });
  await upload(emp, { doc: d, v: V(4) });
  const vs = (await db.query(`select version_no, comment from public.document_versions where document_id=$1 order by version_no`, [d])).rows;
  assert.deepEqual(vs.map((x) => x.version_no), [1, 2, 3]);
  assert.equal(vs[1].comment, 'правки', 'комментарий обрезается по краям');
  assert.equal(vs[2].comment, null, 'пустой комментарий = null');
  assert.equal((await db.query(`select current_version_id from public.documents where id=$1`, [d])).rows[0].current_version_id, V(4));
});

test('загрузка: пустое название берётся из имени файла', async () => {
  const d = (await upload(emp, { title: '   ', v: V(5), name: 'Смета.xlsx' })).rows[0].id;
  assert.equal((await db.query(`select title from public.documents where id=$1`, [d])).rows[0].title, 'Смета.xlsx');
});

test('загрузка: проверки (расширение, путь, раздел, клиент, удалённый документ)', async () => {
  await rejects(upload(emp, { v: V(10), name: 'virus.exe' }), /Допустимы файлы/);
  await rejects(upload(emp, { v: V(10), name: 'a.pdf.exe' }), /Допустимы файлы/);
  await rejects(upload(emp, { v: V(10), path: 'чужой/путь/a.pdf' }), /Неверный путь/);
  await rejects(upload(emp, { v: V(10), path: `${V(10)}x/a.pdf` }), /Неверный путь/);
  await rejects(upload(emp, { v: V(10), type: 'estimate-x' }), /Неизвестный раздел/);
  await rejects(upload({ sub: CLI }, { v: V(10) }), /Нет доступа/);
  await rejects(upload(emp, { doc: '99999999-9999-9999-9999-999999999999', v: V(10) }), /не найден/);
  const d = (await upload(emp, { v: V(11), title: 'Для удаления' })).rows[0].id;
  await as(db, emp, `select public.delete_document($1)`, [d]);
  await rejects(upload(emp, { doc: d, v: V(12) }), /не найден/);
});

test('загрузка: расширение в верхнем регистре допустимо; повтор того же id версии отклоняется', async () => {
  await upload(emp, { v: V(13), name: 'ДОГОВОР.PDF' });
  await rejects(upload(emp, { v: V(13), name: 'a.pdf' }), /duplicate|unique/);
});

test('загрузка: все 10 типов разделов из миграции 018 принимаются', async () => {
  let i = 100;
  for (const t of ['contract', 'addendum', 'offer', 'tz', 'estimate', 'invoice', 'act', 'field', 'recon', 'report']) {
    await upload(emp, { type: t, v: V(i++), title: t });
  }
});

test('загрузка: устаревшие типы (миграция 003: other/survey) уже недопустимы', async () => {
  await rejects(upload(emp, { type: 'other', v: V(200) }), /Неизвестный раздел/);
});

test('make_current_version: переключает версию; чужой/несуществующий — ошибка; удалённый документ не меняется', async () => {
  const d = (await upload(emp, { v: V(20), title: 'Версии' })).rows[0].id;
  await upload(emp, { doc: d, v: V(21) });
  await as(db, emp, `select public.make_current_version($1)`, [V(20)]);
  assert.equal((await db.query(`select current_version_id c from public.documents where id=$1`, [d])).rows[0].c, V(20));
  await rejects(as(db, emp, `select public.make_current_version(gen_random_uuid())`), /Версия не найдена/);
  await rejects(as(db, { sub: CLI }, `select public.make_current_version($1)`, [V(21)]), /Нет доступа/);
  await as(db, emp, `select public.delete_document($1)`, [d]);
  await as(db, emp, `select public.make_current_version($1)`, [V(21)]);
  assert.equal((await db.query(`select current_version_id c from public.documents where id=$1`, [d])).rows[0].c, V(20), 'у удалённого текущая версия не меняется');
});

// ---------- поиск
let S1, S2;
async function seedSearch() {
  S1 = (await upload(emp, { title: 'Смета на бурение скважины', type: 'offer', v: V(300), name: 'smeta.xlsx' })).rows[0].id;
  S2 = (await upload(emp, { title: 'Технический отчёт', type: 'report', v: V(301), name: 'otchet.docx' })).rows[0].id;
  await db.query(`update public.documents set doc_number='А-17/2026', doc_date='2026-03-12', keywords='{геология,скважина}' where id=$1`, [S2]);
  const chunk = (v, kind, extra, text) => db.query(
    `insert into public.document_chunks (version_id, kind, sheet, cell_ref, page_no, section, text, idx, cells) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [v, kind, extra.sheet ?? null, extra.cell ?? null, extra.page ?? null, extra.section ?? null, text, text + ' ' + (extra.idx ?? ''), extra.cells ? JSON.stringify(extra.cells) : null]);
  await chunk(V(300), 'row', { sheet: 'Смета 2', cell: 'A5', cells: [{ r: 'A5', v: 'Бурение' }, { r: 'B5', v: 'скважина глубиной 120 м' }] }, 'Бурение | скважина глубиной 120 м');
  await chunk(V(301), 'paragraph', { section: 'Введение', idx: 'd20260312' }, 'Работы выполнены 12.03.2026 на участке Баянаул');
  await chunk(V(301), 'page', { page: 3 }, 'Гидрогеологическое заключение по участку');
  await chunk(V(301), 'paragraph', { section: 'Итог' }, '100% готово, скидка 50%_проект');
}
const search = (who, q, ...rest) => as(db, who, `select * from public.search_documents($1${rest.length ? ',' + rest.join(',') : ''})`, [q]);

test('поиск: слово из файла находит документ, показывает вкладку и ячейку Excel', async () => {
  const r = await search(emp, 'скважина');
  const h = r.rows.find((x) => x.document_id === S1);
  assert.ok(h);
  assert.match(h.location, /Вкладка «Смета 2», ячейка B5/);
  assert.match(h.snippet, /\[\[скважина\]\]/);
});

test('поиск: страница PDF и раздел Word указываются в месте', async () => {
  const r = await search(emp, 'гидрогеологическое');
  assert.equal(r.rows[0].location, 'Страница 3');
  const w = await search(emp, 'Баянаул');
  assert.equal(w.rows[0].location, 'Раздел «Введение»');
});

test('поиск: дата находится в любом написании (дд.мм.гггг, гггг-мм-дд, «12 марта 2026»)', async () => {
  for (const q of ['12.03.2026', '2026-03-12', '12 марта 2026', '12/03/2026']) {
    const r = await search(emp, q);
    assert.ok(r.rows.some((x) => x.document_id === S2), `не найдено по «${q}»`);
  }
});

test('поиск: номер документа и ключевое слово', async () => {
  assert.ok((await search(emp, 'А-17/2026')).rows.some((x) => x.document_id === S2));
  assert.ok((await search(emp, 'геология')).rows.some((x) => x.document_id === S2));
});

test('поиск: по названию, «Название и реквизиты»', async () => {
  const r = await search(emp, 'технический');
  assert.ok(r.rows.some((x) => x.document_id === S2 && x.location === 'Название и реквизиты'));
});

test('поиск: опечатка в слове терпится, в числе — нет', async () => {
  assert.ok((await search(emp, 'скваджина')).rows.some((x) => x.document_id === S1));
  assert.equal((await search(emp, '12.03.2027')).rows.length, 0);
});

test('поиск: пустой запрос и пробелы — пустой результат без ошибки', async () => {
  assert.equal((await search(emp, '')).rows.length, 0);
  assert.equal((await search(emp, '   ')).rows.length, 0);
  assert.equal((await as(db, emp, `select * from public.search_documents(null)`)).rows.length, 0);
});

test('поиск: фильтры по разделу, расширению, дате', async () => {
  assert.ok((await search(emp, 'скважина', `p_type=>'offer'`)).rows.every((x) => x.doc_type === 'offer'));
  assert.equal((await search(emp, 'скважина', `p_type=>'act'`)).rows.length, 0);
  assert.ok((await search(emp, 'скважина', `p_ext=>'xlsx'`)).rows.every((x) => x.file_name.endsWith('.xlsx')));
  assert.equal((await search(emp, 'геология', `p_from=>'2026-04-01'`)).rows.length, 0);
  assert.ok((await search(emp, 'геология', `p_from=>'2026-03-01', p_to=>'2026-03-31'`)).rows.length > 0);
});

test('поиск: старые версии только с p_old; текущая версия вытесняет прежнюю', async () => {
  const d = (await upload(emp, { title: 'Версионный', v: V(310) })).rows[0].id;
  await db.query(`insert into public.document_chunks (version_id, kind, text, idx, section) values ($1,'paragraph','уникальноеслововерсии1','уникальноеслововерсии1','S')`, [V(310)]);
  await upload(emp, { doc: d, v: V(311) });
  assert.equal((await search(emp, 'уникальноеслововерсии1')).rows.filter((x) => x.document_id === d && x.location !== 'Название и реквизиты').length, 0);
  assert.equal((await search(emp, 'уникальноеслововерсии1', 'p_old=>true')).rows.filter((x) => x.document_id === d).length, 1);
});

test('поиск: удалённый документ не находится даже руководством; клиент ничего не видит', async () => {
  const d = (await upload(emp, { title: 'Скрытый документ', v: V(320) })).rows[0].id;
  await db.query(`insert into public.document_chunks (version_id, kind, text, idx, section) values ($1,'paragraph','секретноеслово','секретноеслово','S')`, [V(320)]);
  assert.equal((await search(emp, 'секретноеслово')).rows.length, 1);
  await as(db, admin, `select public.delete_document($1)`, [d]);
  assert.equal((await search(admin, 'секретноеслово')).rows.length, 0);
  assert.equal((await search({ sub: CLI }, 'скважина')).rows.length, 0);
});

test('поиск: один документ не дублируется в выдаче (миграция 014)', async () => {
  const r = await search(emp, 'скважина');
  const ids = r.rows.map((x) => x.version_id);
  assert.equal(new Set(ids).size, ids.length, 'версия встречается дважды');
});

test('поиск: лимит ограничен 1…200, не больше 5 фрагментов на версию', async () => {
  for (let i = 0; i < 8; i++) await db.query(`insert into public.document_chunks (version_id, kind, text, idx, section) values ($1,'paragraph',$2,$2,'S')`, [V(301), `многоповтор строка ${i}`]);
  assert.equal((await search(emp, 'многоповтор')).rows.length, 5);
  assert.equal((await search(emp, 'многоповтор', 'p_limit=>0')).rows.length, 1);
  assert.equal((await search(emp, 'многоповтор', 'p_limit=>-9')).rows.length, 1);
});

test('поиск: спецсимволы LIKE (% и _) в запросе не должны совпадать со всем подряд', async () => {
  for (const q of ['_', '%', '__']) {
    const r = await search(emp, q);
    assert.equal(r.rows.filter((x) => x.location === 'Название и реквизиты').length, 0, `запрос «${q}» совпал с названиями`);
  }
});

test('поиск: ввод со странными символами не роняет функцию', async () => {
  for (const q of ["'", '"', '( ) & | !', '<->', ':*', 'a'.repeat(5000), '\u0000x'.replace('\u0000', ''), '😀', "'; drop table public.documents; --"]) {
    await search(emp, q);
  }
  assert.ok((await db.query(`select 1 from public.documents limit 1`)).rows.length);
});

test('поиск: обратный слэш в запросе не должен вызывать ошибку базы', async () => {
  for (const q of ['\\', 'путь\\']) await search(emp, q);
});

test('normalize_search_query: даты приводятся к виду из индекса', async () => {
  const n = async (q) => (await db.query(`select public.normalize_search_query($1) r`, [q])).rows[0].r.replace(/\s+/g, ' ');
  assert.equal(await n('12.03.2026'), 'd20260312');
  assert.equal(await n('1.3.2026'), 'd20260301');
  assert.equal(await n('2026-03-12'), 'd20260312');
  assert.equal(await n('акт 5 мая 2025 года'), 'акт d20250505 года');
  assert.equal(await n('31 декабря 2024'), 'd20241231');
  assert.equal(await n(null), '');
  assert.equal(await n('просто текст'), 'просто текст');
});

test('suggest_documents: префикс названия, номер, ключевое слово; спецсимволы экранированы', async () => {
  const s = async (q) => (await as(db, emp, `select * from public.suggest_documents($1)`, [q])).rows;
  assert.ok((await s('техн')).some((x) => x.kind === 'doc' && x.doc_id === S2));
  assert.ok((await s('а-17')).some((x) => x.kind === 'doc' && x.doc_id === S2));
  assert.ok((await s('геол')).some((x) => x.kind === 'kw' && x.label === 'геология'));
  assert.equal((await s('%')).length, 0, '% не должен подходить ко всему');
  assert.equal((await s('_')).length, 0);
  assert.equal((await s('')).length, 0);
  assert.equal((await s('x'.repeat(81))).length, 0);
  assert.ok((await as(db, emp, `select * from public.suggest_documents('т', 100)`)).rows.length <= 12);
});

test('suggest_documents: удалённый документ не подсказывается', async () => {
  const d = (await upload(emp, { title: 'Призрак договор', v: V(330) })).rows[0].id;
  assert.equal((await as(db, emp, `select * from public.suggest_documents('призрак')`)).rows.length, 1);
  await as(db, emp, `select public.delete_document($1)`, [d]);
  assert.equal((await as(db, emp, `select * from public.suggest_documents('призрак')`)).rows.length, 0);
});

test('doc_history: показывает загрузки и правки, открытия — только с p_all', async () => {
  const d = (await upload(emp, { title: 'История', v: V(340) })).rows[0].id;
  await as(db, emp, `update public.documents set title='История 2' where id=$1`, [d]);
  await db.query(`insert into public.audit_log (user_id, action, target) values ($1,'doc.view',$2), ($1,'doc.index',$2), ($1,'auth.login',$2)`, [EMP, d]);
  const h = (await as(db, emp, `select action from public.doc_history($1)`, [d])).rows.map((x) => x.action);
  assert.deepEqual(h.sort(), ['doc.edit', 'doc.upload']);
  const all = (await as(db, emp, `select action from public.doc_history($1, true)`, [d])).rows.map((x) => x.action);
  assert.ok(all.includes('doc.view') && !all.includes('doc.index') && !all.includes('auth.login'));
  await rejects(as(db, { sub: CLI }, `select * from public.doc_history($1)`, [d]), /Только для сотрудников/);
});

test('storage_usage: считает байты, файлы и корзину', async () => {
  const r = (await as(db, admin, `select public.storage_usage() u`)).rows[0].u;
  assert.ok(r.bytes > 0 && r.files > 0 && r.trash_docs >= 1);
  assert.equal(r.old_trash_docs, 0);
});

test('purge_trash: удаляет из корзины только старше 30 дней, чистит записи хранилища, пишет в журнал', async () => {
  const mk = async (n, ago) => {
    const d = (await upload(emp, { title: 'Корзина ' + n, v: V(400 + n) })).rows[0].id;
    await db.query(`insert into storage.objects (bucket_id, name) values ('documents', $1)`, [`${V(400 + n)}/a.pdf`]);
    await db.query(`update public.documents set deleted_at = now() - $2::interval where id=$1`, [d, ago]);
    return d;
  };
  const old = await mk(1, '31 days'), fresh = await mk(2, '29 days');
  await db.query(`select public.purge_trash()`);
  assert.equal((await db.query(`select count(*)::int n from public.documents where id=$1`, [old])).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int n from public.document_versions where document_id=$1`, [old])).rows[0].n, 0, 'версии удаляются каскадом');
  assert.equal((await db.query(`select count(*)::int n from public.documents where id=$1`, [fresh])).rows[0].n, 1);
  assert.equal((await db.query(`select count(*)::int n from storage.objects where name=$1`, [`${V(401)}/a.pdf`])).rows[0].n, 0);
  assert.equal((await db.query(`select count(*)::int n from storage.objects where name=$1`, [`${V(402)}/a.pdf`])).rows[0].n, 1);
  assert.equal((await db.query(`select count(*)::int n from public.audit_log where action='doc.purge'`)).rows[0].n, 1);
});

test('purge_trash: связанные акты не пропадают вместе с договором (parent_id → null)', async () => {
  const P = (await upload(emp, { title: 'Родитель', v: V(450) })).rows[0].id;
  const K = (await upload(emp, { title: 'Дитя', type: 'act', v: V(451) })).rows[0].id;
  await as(db, emp, `update public.documents set parent_id=$1 where id=$2`, [P, K]);
  await db.query(`update public.documents set deleted_at = now() - interval '40 days' where id=$1`, [P]);
  await db.query(`select public.purge_trash()`);
  const r = await db.query(`select parent_id from public.documents where id=$1`, [K]);
  assert.equal(r.rows[0].parent_id, null);
});

test('удаление договора в корзину: привязанные документы остаются «висеть» на удалённом договоре', {
  todo: 'ПОВЕДЕНИЕ: после delete_document(договор) дочерние акты сохраняют parent_id на удалённый договор; триггер проверяет родителя только при смене parent_id/doc_type'
}, async () => {
  const P = (await upload(emp, { title: 'Родитель2', v: V(460) })).rows[0].id;
  const K = (await upload(emp, { title: 'Дитя2', type: 'act', v: V(461) })).rows[0].id;
  await as(db, emp, `update public.documents set parent_id=$1 where id=$2`, [P, K]);
  await as(db, admin, `select public.delete_document($1)`, [P]);
  assert.equal((await db.query(`select parent_id from public.documents where id=$1`, [K])).rows[0].parent_id, null);
});

test('миграции безопасно применяются повторно (README: «можно повторно»)', async () => {
  const files = readdirSync(MIGRATIONS).filter((f) => /^\d+.*\.sql$/.test(f)).sort();
  for (const f of files) {
    const sql = readFileSync(join(MIGRATIONS, f), 'utf8').replace(/create extension if not exists pg_cron[^;]*;/i, '');
    try { await db.exec(sql); } catch (e) { assert.fail(`повторный прогон ${f}: ${e.message}`); }
  }
});

test('повторный прогон миграций не сбрасывает данные и права', async () => {
  assert.ok((await db.query(`select count(*)::int n from public.documents`)).rows[0].n > 5);
  assert.equal((await as(db, { sub: CLI }, `select * from public.documents`)).rows.length, 0);
});
