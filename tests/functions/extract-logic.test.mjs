
import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, cpSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { findDates, dateTokens, numberTokens, requisites, ocrChunks, extract, MAX_CHUNKS } from '../../supabase/functions/_shared/extract.ts';
import { validateCreate, genPassword, lastAdminViolation } from '../../supabase/functions/admin-users/logic.ts';
import { aalOf, sessionOf, reply, fail, cors } from '../../supabase/functions/_shared/http.ts';
import { jwt } from './helpers.mjs';

const FN = new URL('../../supabase/functions/', import.meta.url);

test('даты: граничные случаи', () => {
  assert.deepEqual(findDates('01.01.1899'), [], 'год до 1900');
  assert.deepEqual(findDates('01.01.2101'), [], 'год после 2100');
  assert.deepEqual(findDates('1.3.2026'), ['2026-03-01']);
  assert.deepEqual(findDates('12/03/2026'), ['2026-03-12']);
  assert.deepEqual(findDates('12 МАРТА 2026'), ['2026-03-12'], 'регистр');
  assert.deepEqual(findDates('12 мая 2026'), ['2026-05-12']);
  assert.deepEqual(findDates('12 сентября 2026'), ['2026-09-12']);
  assert.deepEqual(findDates('1 января 2000, 2 февраля 2001'), ['2000-01-01', '2001-02-02']);
  assert.deepEqual(findDates('12 фантазии 2026'), []);
});

test('даты: несуществующий день месяца (31 февраля) не должен попадать в индекс', () => {
  assert.deepEqual(findDates('31.02.2026'), []);
  assert.deepEqual(findDates('30.02.2026'), []);
  assert.deepEqual(findDates('31.04.2026'), []);
});

test('суммы: «800 000,00» находится и как «800000»', () => {
  assert.deepEqual(numberTokens('Итого 800 000,00 тенге').sort(), ['80000000', '800000'].sort());
  assert.deepEqual(numberTokens('1 234 567'), ['1234567']);
  assert.deepEqual(numberTokens('цена 12345.50'), ['12345', '1234550'].sort());
  assert.deepEqual(numberTokens('номер 7'), []);
  assert.deepEqual(numberTokens('1.5 и 2,5'), [], 'малые дроби не индексируются');
});

test('реквизиты: номер и дата из шапки', () => {
  const c = (t) => [{ kind: 'paragraph', text: t, idx: t }];
  assert.equal(requisites(c('Договор № 77 от 01.02.2026')).docNumber, '77');
  assert.equal(requisites(c('Договор № А-17/2026')).docNumber, 'А-17/2026');
  assert.equal(requisites(c('Договор № 77 от 01.02.2026')).docDate, '2026-02-01');
  assert.equal(requisites(c('Без реквизитов')).docNumber, undefined);
  assert.equal(requisites(c('Акт № 12.')).docNumber, '12', 'точка в конце не входит в номер');
});

test('реквизиты: английские слова на «No…/N…» не должны превращаться в номер документа', () => {
  const c = (t) => [{ kind: 'row', text: t, idx: t }];
  for (const t of ['Notes on drilling', 'Name | Value', 'Number of holes: 5', 'NOTICE of works']) {
    assert.equal(requisites(c(t)).docNumber, undefined, t);
  }
});

test('реквизиты: ищутся только в первых 60 фрагментах', () => {
  const chunks = Array.from({ length: 70 }, (_, i) => ({ kind: 'paragraph', text: i === 65 ? 'Договор № 99' : 'текст', idx: '' }));
  assert.equal(requisites(chunks).docNumber, undefined);
});

test('OCR: пустые страницы пропускаются, страница по умолчанию 1, лимит 200 страниц, длинный текст режется', () => {
  assert.deepEqual(ocrChunks([{ page: 1, text: '   ' }]), []);
  assert.equal(ocrChunks([{ page: 'x', text: 'привет' }])[0].page_no, 1);
  assert.equal(ocrChunks(Array.from({ length: 250 }, (_, i) => ({ page: i + 1, text: 'a' }))).length, 200);
  const big = ocrChunks([{ page: 2, text: 'я'.repeat(9000) }]);
  assert.deepEqual(big.map((c) => c.text.length), [4000, 4000, 1000]);
  assert.equal(ocrChunks([{ page: 1, text: null }]).length, 0);
  assert.ok(ocrChunks([{ page: 1, text: 'акт от 12.03.2026' }])[0].idx.includes('d20260312'));
});

test('extract: расширение в верхнем регистре и без расширения', async () => {
  assert.equal((await extract('FILE', new Uint8Array([1, 2, 3, 4, 5, 6]))).ok, false);
  const r = await extract('ОТЧЁТ.XLSX', new Uint8Array(readFileSync(new URL('_shared/testdata/smeta.xlsx', FN))));
  assert.equal(r.ok, true);
});

test('extract: .docx/.xlsx без zip-сигнатуры, .pdf без %PDF, .xls без OLE — «повреждён»', async () => {
  for (const n of ['a.docx', 'a.xlsx', 'a.xlsm', 'a.pdf', 'a.xls']) {
    const r = await extract(n, new Uint8Array(20).fill(7));
    assert.equal(r.ok, false, n); assert.equal(r.reason, 'error', n); assert.match(r.message, /повреждён/);
  }
  assert.equal((await extract('a.pdf', new Uint8Array(0))).ok, false);
});

test('extract: подмена — zip под видом pdf отклоняется', async () => {
  const zip = new Uint8Array(await new JSZip().file('a.txt', 'x').generateAsync({ type: 'uint8array' }));
  assert.equal((await extract('a.pdf', zip)).ok, false);
});

async function docx(bodyXml, { numbering = false } = {}) {
  const z = new JSZip();
  z.file('[Content_Types].xml', `<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>${numbering ? '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' : ''}</Types>`);
  z.file('_rels/.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  z.file('word/_rels/document.xml.rels', `<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${numbering ? '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/>' : ''}</Relationships>`);
  if (numbering) z.file('word/numbering.xml', `<?xml version="1.0"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>`);
  z.file('word/document.xml', `<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${bodyXml}</w:body></w:document>`);
  return new Uint8Array(await z.generateAsync({ type: 'uint8array' }));
}
const P = (t) => `<w:p><w:r><w:t>${t}</w:t></w:r></w:p>`;
const LI = (t) => `<w:p><w:pPr><w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr></w:pPr><w:r><w:t>${t}</w:t></w:r></w:p>`;

test('Word: обычный абзац и заголовок попадают в индекс с разделом', async () => {
  const r = await extract('a.docx', await docx(`<w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Введение</w:t></w:r></w:p>${P('Текст раздела')}`));
  assert.equal(r.ok, true);
  assert.ok(r.chunks.some((c) => c.text === 'Текст раздела' && c.section === 'Введение'));
});

test('Word: сущности (&amp; &lt;) в тексте раскодируются', async () => {
  const r = await extract('a.docx', await docx(P('Иванов &amp; Петров &lt;ООО&gt;')));
  assert.ok(r.chunks.some((c) => c.text === 'Иванов & Петров <ООО>'));
});

test('Word: пункты маркированного списка попадают в поиск', async () => {
  const r = await extract('a.docx', await docx(P('Перечень работ:') + LI('бурение скважин') + LI('геодезическая съёмка'), { numbering: true }));
  assert.equal(r.ok, true);
  assert.ok(r.chunks.some((c) => c.text.includes('бурение скважин')), 'текст пункта списка потерян; найдено: ' + JSON.stringify(r.chunks.map((c) => c.text)));
});

test('Excel: пустая книга и книга без ячеек не падают; даты читаются как YYYY-MM-DD', async () => {
  const XLSX = (await import('xlsx')).default ?? (await import('xlsx'));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([]), 'Пусто');
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Дата', '12.03.2026'], ['', ''], ['Итого', '1 250 000,50']]), 'Данные');
  const r = await extract('a.xlsx', new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
  assert.equal(r.ok, true);
  assert.equal(r.chunks.length, 2, 'пустая строка пропущена');
  assert.ok(r.chunks[0].idx.includes('d20260312'));
  assert.ok(r.chunks[1].idx.includes('1250000'));
  assert.equal(r.chunks[1].cell_ref, 'A3');
});

test('Excel: ячейка-дата с коротким форматом (м/д/гг, дд.мм.гг) находится по полной дате', async () => {
  const XLSX = (await import('xlsx')).default ?? (await import('xlsx'));
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Дата', new Date(Date.UTC(2026, 2, 12))]]), 'a');
  const r = await extract('a.xlsx', new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
  assert.ok(r.chunks[0].idx.includes('d20260312'), 'idx: ' + r.chunks[0].idx);
});

test('Excel: больше MAX_CHUNKS строк — усечение с признаком truncated', async () => {
  const XLSX = (await import('xlsx')).default ?? (await import('xlsx'));
  const rows = Array.from({ length: MAX_CHUNKS + 5 }, (_, i) => ['строка', i]);
  const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(rows), 'Большой');
  const r = await extract('big.xlsx', new Uint8Array(XLSX.write(wb, { type: 'array', bookType: 'xlsx' })));
  assert.equal(r.chunks.length, MAX_CHUNKS); assert.equal(r.truncated, true);
});

// ---------------- logic.ts
test('validateCreate: граничные значения', () => {
  assert.equal(validateCreate({ email: 'a@b.kz', full_name: 'я'.repeat(120) }).ok, true);
  assert.equal(validateCreate({ email: 'a@b.kz', full_name: 'я'.repeat(121) }).ok, false);
  assert.equal(validateCreate({ email: 'a@b.kz', full_name: '   ' }).ok, false);
  assert.equal(validateCreate({ email: 'a b@c.kz', full_name: 'А' }).ok, false);
  assert.equal(validateCreate({ email: 'a@b', full_name: 'А' }).ok, false);
  assert.equal(validateCreate({ email: 'a@@b.kz', full_name: 'А' }).ok, false);
  assert.equal(validateCreate({ email: null, full_name: null }).ok, false);
  assert.equal(validateCreate({ email: 'a@b.kz', full_name: 'А', role: 'admin' }).value.role, 'admin');
  assert.equal(validateCreate({ email: 'a@b.kz', full_name: 'А', mode: 'x' }).value.mode, 'invite');
});

test('genPassword: нет похожих символов, достаточно случайности', () => {
  const set = new Set(); for (let i = 0; i < 200; i++) set.add(genPassword());
  assert.equal(set.size, 200);
  for (const p of set) assert.match(p, /^[A-HJ-NP-Za-km-z2-9]+$/);
  assert.equal(genPassword(30).length, 30);
});

test('lastAdminViolation: все ветви', () => {
  const m = [{ id: 'a', role: 'admin', active: true }, { id: 'b', role: 'admin', active: false }, { id: 'e', role: 'employee', active: true }];
  assert.equal(lastAdminViolation(m, 'a', { role: 'employee' }), true);
  assert.equal(lastAdminViolation(m, 'a', { active: false }), true, 'второй админ заблокирован — не считается');
  assert.equal(lastAdminViolation(m, 'a', { role: 'admin' }), false);
  assert.equal(lastAdminViolation(m, 'a', {}), false);
  assert.equal(lastAdminViolation(m, 'e', { role: 'client' }), false);
  assert.equal(lastAdminViolation(m, 'b', { active: false }), false, 'уже заблокированный');
  assert.equal(lastAdminViolation(m, 'zzz', { active: false }), false);
  assert.equal(lastAdminViolation([...m, { id: 'c', role: 'admin', active: true }], 'a', { active: false }), false);
});

// ---------------- http.ts
test('JWT-помощники: мусор не роняет, значения читаются, base64url поддерживается', () => {
  assert.equal(aalOf('мусор'), ''); assert.equal(aalOf(''), ''); assert.equal(sessionOf('a.b.c'), '');
  assert.equal(aalOf(jwt({ aal: 'aal2' })), 'aal2');
  assert.equal(sessionOf(jwt({ session_id: 'abc-123' })), 'abc-123');
  assert.equal(sessionOf(jwt({ x: 1 })), '');
});

test('JWT-помощники: кириллица в claims читается без искажений', () => {
  assert.equal(sessionOf(jwt({ session_id: 'сессия' })), 'сессия');
});

test('ответы: JSON с CORS-заголовками и нужным статусом', async () => {
  const r = fail('нет', 403);
  assert.equal(r.status, 403); assert.equal(r.headers.get('content-type'), 'application/json');
  assert.equal(r.headers.get('access-control-allow-origin'), '*');
  assert.deepEqual(await r.json(), { error: 'нет' });
  assert.equal(reply({ a: 1 }).status, 200);
  assert.match(cors['Access-Control-Allow-Headers'], /authorization/);
});

// ---------------- dist/
test('dist/*.ts собраны из актуальных исходников (bundle.py ничего не меняет)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'fn-'));
  cpSync(fileURLToPath(FN), tmp, { recursive: true });
  execFileSync('python', ['-X', 'utf8', 'bundle.py'], { cwd: tmp });
  for (const f of readdirSync(join(tmp, 'dist'))) {
    const fresh = readFileSync(join(tmp, 'dist', f), 'utf8');
    const committed = readFileSync(new URL('dist/' + f, FN), 'utf8');
    assert.equal(committed.replace(/\r\n/g, '\n'), fresh.replace(/\r\n/g, '\n'), `dist/${f} устарел: запустите python bundle.py`);
  }
});
