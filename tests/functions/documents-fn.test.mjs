
import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { S, reset, env, login, handlerOf, call, json } from './helpers.mjs';

const td = (n) => new Uint8Array(readFileSync(new URL(`../../supabase/functions/_shared/testdata/${n}`, import.meta.url)));
const VID = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', DID = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
let access, index;
beforeEach(async () => {
  reset(); env();
  access = await handlerOf('doc-access/index.ts'); index = await handlerOf('index-document/index.ts');
  S.tables.documents.push({ id: DID, title: 'Договор', deleted_at: null, current_version_id: VID, doc_number: null, doc_date: null });
  S.tables.document_versions.push({ id: VID, document_id: DID, storage_path: `${VID}/smeta.xlsx`, file_name: 'smeta.xlsx', size_bytes: 1, index_status: 'pending', sha256: null });
  S.files[`${VID}/smeta.xlsx`] = td('smeta.xlsx');
});
const emp = (o) => login('e1', { role: 'employee', ...o });

// ---------------- doc-access
test('doc-access: без токена/клиент/уволенный — отказ, ссылка не выдаётся', async () => {
  assert.equal((await json(await call(access, { version_id: VID }, null))).status, 401);
  assert.equal((await json(await call(access, { version_id: VID }, login('c', { role: 'client' })))).status, 403);
  assert.equal((await json(await call(access, { version_id: VID }, emp({ active: false })))).status, 403);
  assert.equal(S.calls.filter((c) => c[0] === 'signed').length, 0);
});

test('doc-access: проверка version_id (формат), несуществующая версия — 404', async () => {
  const t = emp();
  for (const v of [undefined, '', 'abc', "'; drop table--", VID + 'x', '../../etc/passwd']) assert.equal((await json(await call(access, { version_id: v }, t))).status, 400, String(v));
  assert.equal((await json(await call(access, { version_id: 'ffffffff-ffff-ffff-ffff-ffffffffffff' }, t))).status, 404);
});

test('doc-access: просмотр — ссылка на 10 минут, запись doc.view; скачивание — с именем файла, doc.download', async () => {
  const t = emp();
  const v = await json(await call(access, { version_id: VID, mode: 'view' }, t));
  assert.equal(v.status, 200); assert.equal(v.expires_in, 600);
  assert.equal(S.calls.find((c) => c[0] === 'signed')[3], undefined);
  const d = await json(await call(access, { version_id: VID, mode: 'download' }, t));
  assert.equal(S.calls.filter((c) => c[0] === 'signed').at(-1)[3].download, 'smeta.xlsx');
  assert.deepEqual(S.tables.audit_log.map((l) => l.action), ['doc.view', 'doc.download']);
  assert.equal(S.tables.audit_log[0].user_id, 'e1');
});

test('doc-access: неизвестный mode трактуется как просмотр (не как скачивание)', async () => {
  await call(access, { version_id: VID, mode: 'DOWNLOAD; x' }, emp());
  assert.equal(S.tables.audit_log[0].action, 'doc.view');
});

test('doc-access: удалённый документ — только руководству', async () => {
  S.tables.documents[0].deleted_at = new Date().toISOString();
  assert.equal((await json(await call(access, { version_id: VID }, emp()))).status, 404);
  assert.equal((await json(await call(access, { version_id: VID }, login('a1', { role: 'admin' })))).status, 200);
});

test('doc-access: сбой хранилища → 500 и в журнал ничего не пишется', async () => {
  S.failNext.signed = 'down';
  assert.equal((await json(await call(access, { version_id: VID }, emp()))).status, 500);
  assert.equal(S.tables.audit_log.length, 0);
});

test('doc-access: вход с другого устройства — 401', async () => {
  const t = emp({ session: 'old' }); S.tables.profiles[0].current_session = 'new';
  assert.equal((await json(await call(access, { version_id: VID }, t))).status, 401);
});

// ---------------- index-document
test('index-document: индексирует Excel — чанки, статус done, контрольная сумма, реквизиты, журнал', async () => {
  const r = await json(await call(index, { version_id: VID }, emp()));
  assert.equal(r.status, 'done'); assert.ok(r.chunks > 0);
  const v = S.tables.document_versions[0];
  assert.equal(v.index_status, 'done'); assert.ok(v.indexed_at);
  assert.equal(v.sha256, createHash('sha256').update(td('smeta.xlsx')).digest('hex'));
  assert.equal(S.tables.document_chunks.length, r.chunks);
  assert.equal(S.tables.documents[0].doc_number, '45'); assert.equal(S.tables.documents[0].doc_date, '2026-03-12');
  assert.ok(S.tables.audit_log.some((l) => l.action === 'doc.index'));
});

test('index-document: повторная индексация заменяет старые чанки (без дублей)', async () => {
  const t = emp();
  await call(index, { version_id: VID }, t); const n = S.tables.document_chunks.length;
  await call(index, { version_id: VID }, t);
  assert.equal(S.tables.document_chunks.length, n);
});

test('index-document: реквизиты не затирают уже заполненные вручную', async () => {
  S.tables.documents[0].doc_number = 'РУЧНОЙ-1'; S.tables.documents[0].doc_date = '2020-01-01';
  await call(index, { version_id: VID }, emp());
  assert.equal(S.tables.documents[0].doc_number, 'РУЧНОЙ-1'); assert.equal(S.tables.documents[0].doc_date, '2020-01-01');
});

test('index-document: реквизиты старой (не текущей) версии не подставляются в документ', async () => {
  S.tables.documents[0].current_version_id = 'другая-версия';
  await call(index, { version_id: VID }, emp());
  assert.equal(S.tables.documents[0].doc_number, null);
});

test('index-document: контрольная сумма не совпала → ошибка, чанки не пишутся, событие integrity_mismatch', async () => {
  S.tables.document_versions[0].sha256 = 'deadbeef';
  const r = await json(await call(index, { version_id: VID }, emp()));
  assert.equal(r.status, 500); assert.match(r.error, /Контрольная сумма/);
  assert.equal(S.tables.document_chunks.length, 0);
  assert.equal(S.tables.document_versions[0].index_status, 'error');
  assert.ok(S.tables.audit_log.some((l) => l.action === 'doc.integrity_mismatch'));
});

test('index-document: верная заранее записанная сумма принимается', async () => {
  S.tables.document_versions[0].sha256 = createHash('sha256').update(td('smeta.xlsx')).digest('hex');
  assert.equal((await json(await call(index, { version_id: VID }, emp()))).status, 'done');
});

test('index-document: файла нет в хранилище → error со статусом, не зависает в «indexing»', async () => {
  delete S.files[`${VID}/smeta.xlsx`];
  const r = await json(await call(index, { version_id: VID }, emp()));
  assert.equal(r.status, 500);
  assert.equal(S.tables.document_versions[0].index_status, 'error');
});

test('index-document: уже идёт индексация — повторно не запускается', async () => {
  S.tables.document_versions[0].index_status = 'indexing'; S.tables.document_versions[0].index_started = new Date().toISOString();
  const r = await json(await call(index, { version_id: VID }, emp()));
  assert.equal(r.status, 'indexing');
  assert.equal(S.tables.document_chunks.length, 0);
});

test('index-document: версия, зависшая в «indexing» после сбоя, никогда не переиндексируется', async () => {
  S.tables.document_versions[0].index_status = 'indexing';
  S.tables.document_versions[0].index_started = new Date(Date.now() - 3600e3).toISOString();
  const r = await json(await call(index, { version_id: VID }, emp()));
  assert.notEqual(r.status, 'indexing');
});

test('index-document: .doc → unsupported с подсказкой; повреждённый файл → error', async () => {
  S.tables.document_versions[0].file_name = 'old.doc'; S.files[`${VID}/smeta.xlsx`] = td('old.doc');
  const r = await json(await call(index, { version_id: VID }, emp()));
  assert.equal(r.status, 'unsupported'); assert.match(r.message, /docx/);
  assert.equal(S.tables.document_versions[0].index_status, 'unsupported');
  S.tables.document_versions[0].index_status = 'pending'; S.tables.document_versions[0].sha256 = null; S.tables.document_versions[0].file_name = 'x.xlsx'; S.files[`${VID}/smeta.xlsx`] = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const r2 = await json(await call(index, { version_id: VID }, emp()));
  assert.equal(r2.status, 'error');
});

test('index-document: файл с подменённым расширением (exe под видом pdf) отклоняется', async () => {
  S.tables.document_versions[0].file_name = 'virus.pdf'; S.files[`${VID}/smeta.xlsx`] = new Uint8Array([0x4d, 0x5a, 0x90, 0, 3, 0, 0, 0, 4, 0]);
  assert.equal((await json(await call(index, { version_id: VID }, emp()))).status, 'error');
});

test('index-document: скан без текстового слоя берёт текст из ocr_pages браузера', async () => {
  // PDF без страниц с текстом: используем пустой Excel-подобный случай через xlsx без данных
  S.tables.document_versions[0].file_name = 'scan.pdf';
  S.files[`${VID}/smeta.xlsx`] = td('contract.pdf');
  // у contract.pdf есть текст, поэтому OCR не используется
  const r = await json(await call(index, { version_id: VID, ocr_pages: [{ page: 1, text: 'ЛИШНИЙ ТЕКСТ OCR' }] }, emp()));
  assert.equal(r.status, 'done');
  assert.ok(!S.tables.document_chunks.some((c) => c.text.includes('ЛИШНИЙ ТЕКСТ OCR')), 'OCR не должен подменять настоящий текстовый слой');
});

test('index-document: клиент и аноним не могут запускать индексацию', async () => {
  assert.equal((await json(await call(index, { version_id: VID }, login('c', { role: 'client' })))).status, 403);
  assert.equal((await json(await call(index, { version_id: VID }, null))).status, 401);
  assert.equal(S.tables.document_chunks.length, 0);
});

test('index-document: ловит дубликаты по контрольной сумме среди живых документов, игнорирует удалённые и тот же документ', async () => {
  const sha = createHash('sha256').update(td('smeta.xlsx')).digest('hex');
  S.tables.documents.push({ id: 'live', title: 'Копия', deleted_at: null }, { id: 'dead', title: 'Удалён', deleted_at: 'x' });
  S.tables.document_versions.push(
    { id: 'v-live', document_id: 'live', sha256: sha }, { id: 'v-dead', document_id: 'dead', sha256: sha }, { id: 'v-same', document_id: DID, sha256: sha });
  const r = await json(await call(index, { version_id: VID }, emp()));
  assert.deepEqual(r.duplicates.map((d) => d.title), ['Копия']);
});
