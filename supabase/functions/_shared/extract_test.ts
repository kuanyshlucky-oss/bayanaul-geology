// deno test -A --import-map=../import_map.json extract_test.ts
import assert from 'node:assert/strict';
import { dateTokens, extract, findDates } from './extract.ts';

const load = (n: string) => Deno.readFile(new URL(`./testdata/${n}`, import.meta.url));

Deno.test('даты в разных форматах приводятся к одному токену', () => {
  assert.deepEqual(findDates('от 12.03.2026'), ['2026-03-12']);
  assert.deepEqual(findDates('2026-03-12'), ['2026-03-12']);
  assert.deepEqual(findDates('12 марта 2026 года'), ['2026-03-12']);
  assert.deepEqual(findDates('5 мая 2025'), ['2025-05-05']);
  assert.deepEqual(findDates('31.31.2026 и 99 числа'), []);
  assert.deepEqual(dateTokens('12.03.2026 и 12 марта 2026'), ['d20260312']);
});

Deno.test('Excel: все вкладки, включая скрытую, с адресом ячейки', async () => {
  const r = await extract('smeta.xlsx', await load('smeta.xlsx'));
  assert.ok(r.ok);
  const sheets = new Set(r.chunks.map((c) => c.sheet));
  assert.deepEqual([...sheets].sort(), ['Замеры', 'Скрытый', 'Смета 2', 'Титул'].sort());
  const z = r.chunks.find((c) => c.sheet === 'Замеры')!;
  assert.equal(z.cell_ref, 'B14');
  assert.ok(z.idx.includes('d20260315'));
  assert.equal(r.docNumber, '45');
  assert.equal(r.docDate, '2026-03-12');
});

Deno.test('Word: абзацы, строки таблицы, колонтитул, реквизиты', async () => {
  const r = await extract('report.docx', await load('report.docx'));
  assert.ok(r.ok);
  assert.ok(r.chunks.some((c) => c.kind === 'table_row' && c.text.includes('120 м')));
  assert.ok(r.chunks.some((c) => c.kind === 'header' && c.text.includes('конфиденциально')));
  assert.equal(r.docNumber, 'А-17/2026');
  assert.equal(r.docDate, '2026-03-12');
});

Deno.test('PDF: по страницам, кириллица читается', async () => {
  const r = await extract('contract.pdf', await load('contract.pdf'));
  assert.ok(r.ok);
  assert.deepEqual(r.chunks.map((c) => c.page_no), [1, 2]);
  assert.ok(r.chunks[1].text.includes('гидрогеологическое'));
  assert.equal(r.docNumber, '77');
  assert.equal(r.docDate, '2026-02-01');
});

Deno.test('.doc и неизвестные форматы: понятное сообщение, без падения', async () => {
  const a = await extract('old.doc', await load('old.doc'));
  assert.ok(!a.ok && a.reason === 'unsupported' && a.message.includes('.docx'));
  const b = await extract('x.exe', new Uint8Array([1, 2, 3]));
  assert.ok(!b.ok && b.reason === 'unsupported');
});

Deno.test('повреждённый файл не роняет функцию', async () => {
  const r = await extract('broken.xlsx', new Uint8Array([1, 2, 3, 4, 5]));
  assert.ok(!r.ok);
});
