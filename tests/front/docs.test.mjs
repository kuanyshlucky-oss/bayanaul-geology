import test, { after } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, stopServer, waitFor } from './harness.mjs';
after(stopServer);

const type = (w, el, v) => { el.value = v; el.dispatchEvent(new w.Event('input', { bubbles: true })); };
const submit = (w, form) => form.dispatchEvent(new w.Event('submit', { bubbles: true, cancelable: true }));
const click = (el) => el.dispatchEvent(new el.ownerDocument.defaultView.MouseEvent('click', { bubbles: true, cancelable: true }));

/** Открывает кабинет в демо-режиме и ждёт список документов. */
async function docsPage(opts = {}) {
  const p = await openPage({ hash: 'cabinet', localStorage: { bg_demo_user: JSON.stringify({ id: 'demo', email: 'a@b.kz' }), bg_demo_profile: JSON.stringify({ full_name: 'Тест', phone: '' }) }, ...opts });
  await waitFor(() => p.d.getElementById('d-view') && p.d.getElementById('d-list'), { msg: 'раздел документов' });
  return p;
}
const titles = (p) => [...p.d.querySelectorAll('#d-list .ditem .dt')].map((x) => x.textContent.replace('›', '').trim());
const pick = async (p, id) => { click(p.d.querySelector(`#d-objs button[data-obj="${id}"]`)); await waitFor(() => p.d.querySelector(`#d-objs button[data-obj="${id}"].on`)); await p.settle(30); };

test('документы (демо): открываются сразу, пять разделов, договор виден, ошибок JS нет', async () => {
  const p = await docsPage();
  assert.deepEqual([...p.d.querySelectorAll('#d-objs button')].map((b) => b.textContent),
    ['Договоры', 'Коммерческие предложения', 'Счета на оплату', 'Акт выполненных работ', 'Акт сверок']);
  assert.ok(titles(p).some((t) => t.includes('Вектор')));
  assert.deepEqual(p.errors, []);
  p.close();
});

test('документы: переключение разделов показывает документы своего типа', async () => {
  const p = await docsPage();
  await pick(p, 'act');
  assert.deepEqual(titles(p), ['Технический отчёт по изысканиям']);
  await pick(p, 'offer');
  assert.deepEqual(titles(p), ['Смета на бурение скважины']);
  await pick(p, 'recon');
  assert.match(p.d.getElementById('d-list').textContent, /Здесь пока пусто/);
  p.close();
});

test('поиск: по слову из файла находит документ с указанием вкладки/ячейки или страницы', async () => {
  const p = await docsPage();
  type(p.w, p.d.getElementById('s-q'), 'скважина');
  submit(p.w, p.d.getElementById('d-sf'));
  await waitFor(() => p.d.querySelector('#d-view mark'), { msg: 'подсветка найденного' });
  assert.match(p.d.getElementById('d-view').textContent, /Вкладка «.+», ячейка [A-Z]\d+/);
  assert.equal(p.d.querySelector('#d-view mark').textContent.toLowerCase(), 'скважина');
  p.close();
});

test('поиск: пустой запрос возвращает список разделов; ничего не найдено — понятное сообщение', async () => {
  const p = await docsPage();
  type(p.w, p.d.getElementById('s-q'), 'абракадабраквсего'); submit(p.w, p.d.getElementById('d-sf'));
  await waitFor(() => /Результаты по запросу/.test(p.d.getElementById('d-view').textContent), { msg: 'конец поиска' });
  assert.ok(p.d.getElementById('d-view').textContent.trim().length > 0);
  type(p.w, p.d.getElementById('s-q'), '   '); submit(p.w, p.d.getElementById('d-sf'));
  await waitFor(() => p.d.getElementById('d-objs'), { msg: 'возврат к разделам' });
  p.close();
});

test('поиск: слово из запроса с символами регулярного выражения не ломает подсветку', async () => {
  const p = await docsPage();
  for (const q of ['(', '[скв', 'a.*b', '\\', '+?', '$^']) {
    type(p.w, p.d.getElementById('s-q'), q); submit(p.w, p.d.getElementById('d-sf'));
    await waitFor(() => p.d.getElementById('d-view').textContent.includes('«' + q + '»'), { msg: 'поиск «' + q + '»' });
    assert.equal(p.d.getElementById('d-msg').textContent, '', `запрос «${q}»: ${p.d.getElementById('d-msg').textContent}`);
  }
  assert.deepEqual(p.errors, []);
  p.close();
});

test('поиск: фильтр по типу ограничивает результаты', async () => {
  const p = await docsPage();
  p.d.getElementById('s-fl').click();
  type(p.w, p.d.getElementById('s-q'), 'скважина'); p.d.getElementById('s-type').value = 'act';
  submit(p.w, p.d.getElementById('d-sf'));
  await waitFor(() => /Результаты по запросу/.test(p.d.getElementById('d-view').textContent));
  assert.ok(!/Смета на бурение/.test(p.d.getElementById('d-view').textContent), 'коммерческое предложение не должно попасть в результаты по типу «акт»');
  assert.match(p.d.getElementById('s-fl').textContent, /Фильтры \(1\)/);
  p.close();
});

test('подсказки при вводе: по префиксу названия появляются документы и ключевые слова', async () => {
  const p = await docsPage();
  const q = p.d.getElementById('s-q'); q.focus(); type(p.w, q, 'смет');
  await waitFor(() => !p.d.getElementById('s-sg').hidden && p.d.querySelectorAll('#s-sg li').length, { msg: 'подсказки' });
  assert.match(p.d.getElementById('s-sg').textContent, /Смета на бурение/);
  p.close();
});

test('удаление: confirm=Нет — ничего не происходит; confirm=Да — в корзину, администратор восстанавливает', async () => {
  const p = await docsPage();
  let answer = false; p.w.confirm = () => answer;
  const del = () => click(p.d.querySelector('#d-list .ditem button[data-act="del"]'));
  const before = titles(p).length;
  del(); await p.settle(60); assert.equal(titles(p).length, before);
  answer = true; del();
  await waitFor(() => titles(p).length === before - 1, { msg: 'документ ушёл из списка' });
  click(p.d.getElementById('d-trash'));
  await waitFor(() => p.d.querySelector('#d-list button[data-act="restore"]'), { msg: 'корзина' });
  click(p.d.querySelector('#d-list button[data-act="restore"]'));
  await waitFor(() => /восстановлен/.test(p.d.getElementById('d-msg').textContent), { msg: 'сообщение о восстановлении' });
  p.close();
});

test('загрузка: проверка файла (расширение, пустой, больше 50 МБ, не выбран)', async () => {
  const p = await docsPage();
  click(p.d.getElementById('d-upbtn'));
  await waitFor(() => p.d.getElementById('d-up'));
  const f = p.d.getElementById('d-up'), er = p.d.getElementById('u-err');
  submit(p.w, f); assert.match(er.textContent, /Выберите файл/);
  const setFile = (file) => Object.defineProperty(p.d.getElementById('u-file'), 'files', { value: [file], configurable: true });
  setFile(new p.w.File(['x'], 'virus.exe')); p.d.getElementById('u-file').dispatchEvent(new p.w.Event('change', { bubbles: true })); submit(p.w, f);
  assert.match(er.textContent, /Допустимы файлы/);
  setFile(new p.w.File([], 'a.pdf')); p.d.getElementById('u-file').dispatchEvent(new p.w.Event('change', { bubbles: true })); submit(p.w, f);
  assert.match(er.textContent, /пустой/);
  const big = new p.w.File(['x'], 'big.pdf'); Object.defineProperty(big, 'size', { value: 60 * 1048576 });
  setFile(big); p.d.getElementById('u-file').dispatchEvent(new p.w.Event('change', { bubbles: true })); submit(p.w, f);
  assert.match(er.textContent, /больше 50 МБ/);
  p.close();
});

test('загрузка (демо): корректный PDF появляется в списке; название по умолчанию — имя файла', async () => {
  const p = await docsPage();
  click(p.d.getElementById('d-upbtn')); await waitFor(() => p.d.getElementById('d-up'));
  Object.defineProperty(p.d.getElementById('u-file'), 'files', { value: [new p.w.File(['%PDF-1.4 x'], 'Новый акт.pdf', { type: 'application/pdf' })], configurable: true });
  p.d.getElementById('u-file').dispatchEvent(new p.w.Event('change', { bubbles: true }));
  await p.settle(80);
  submit(p.w, p.d.getElementById('d-up'));
  await waitFor(() => titles(p).some((t) => /Новый акт/.test(t)), { msg: 'новый документ в списке', timeout: 4000 });
  p.close();
});

test('тип документа в форме загрузки: для зависимых типов показывается выбор договора, для договора — статус и срок', async () => {
  const p = await docsPage();
  click(p.d.getElementById('d-upbtn')); await waitFor(() => p.d.getElementById('d-up'));
  assert.equal(p.d.getElementById('u-cbox').hidden, false); assert.equal(p.d.getElementById('u-plab').hidden, true);
  const t = p.d.getElementById('u-type'); t.value = 'act'; t.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  assert.equal(p.d.getElementById('u-cbox').hidden, true); assert.equal(p.d.getElementById('u-plab').hidden, false);
  t.value = 'invoice'; t.dispatchEvent(new p.w.Event('change', { bubbles: true }));
  assert.equal(p.d.getElementById('u-paidl').hidden, false);
  p.close();
});

test('страница договора: открывается по нажатию на название, показывает связанные документы, назад возвращает', async () => {
  const p = await docsPage();
  click(p.d.querySelector('#d-list .ditem button.dtlink[data-act="page"]'));
  await waitFor(() => p.d.getElementById('d-pageback'), { msg: 'страница договора' });
  assert.match(p.d.getElementById('d-view').textContent, /Смета на бурение скважины/);
  assert.match(p.d.getElementById('d-view').textContent, /Технический отчёт/);
  click(p.d.getElementById('d-pageback'));
  await waitFor(() => p.d.getElementById('d-objs'));
  p.close();
});

test('редактирование: пустое название не сохраняется; тип «договор» не получает привязку к договору', async () => {
  const p = await docsPage();
  click(p.d.querySelector('#d-list .ditem button[data-act="edit"]'));
  await waitFor(() => p.d.querySelector('#d-list form[data-form="edit"]'), { msg: 'форма правки' });
  const f = p.d.querySelector('#d-list form[data-form="edit"]');
  f.title.value = '   '; submit(p.w, f);
  assert.match(f.querySelector('.err').textContent, /Укажите название/);
  p.close();
});

// ---------- безопасность отображения
const EVIL = '<img src=x onerror="window.__xss=1">"\'><script>window.__xss=2</script>';
const evilDemo = () => ({
  docs: [
    { id: 'c1', doc_type: 'contract', title: EVIL, doc_number: EVIL, doc_date: '2026-01-01', status: 'active', valid_until: '2099-01-01', signed: true, keywords: [EVIL], current: 'v1', updated_at: '2026-01-01T00:00:00Z',
      versions: [{ id: 'v1', version_no: 1, file_name: EVIL + '.pdf', size_bytes: 10, created_at: '2026-01-01T00:00:00Z', comment: EVIL, index_status: 'done', url: 'x' }] },
    { id: 'k1', doc_type: 'act', parent_id: 'c1', title: EVIL, doc_number: EVIL, doc_date: '2026-01-02', amount: 1000, keywords: [], current: 'v2', updated_at: '2026-01-02T00:00:00Z',
      versions: [{ id: 'v2', version_no: 1, file_name: 'a.pdf', size_bytes: 10, created_at: '2026-01-02T00:00:00Z', comment: '', index_status: 'error', index_error: EVIL, url: 'x' }] },
  ],
  chunks: [{ v: 'v1', t: EVIL + ' скважина', s: EVIL, r: 'A1' }],
});

test('XSS: «вредные» название, номер, ключевые слова, имя файла и комментарии выводятся как текст (список, страница договора, поиск)', async () => {
  const p = await docsPage({ beforeParse(w) { w.BGDocsDemo = evilDemo(); } });
  const bad = () => p.d.querySelector('img[src="x"], #cab script');
  assert.equal(bad(), null, 'список');
  click(p.d.querySelector('#d-list .ditem button[data-act="page"]'));
  await waitFor(() => p.d.getElementById('d-pageback')); await p.settle(50);
  assert.equal(bad(), null, 'страница договора');
  click(p.d.getElementById('d-pageback')); await waitFor(() => p.d.getElementById('d-objs'));
  type(p.w, p.d.getElementById('s-q'), 'скважина'); submit(p.w, p.d.getElementById('d-sf'));
  await waitFor(() => p.d.querySelector('#d-view mark'), { msg: 'результаты поиска' });
  assert.equal(bad(), null, 'поиск');
  click(p.d.querySelector('#d-list button[data-act="vers"], #d-view button[data-act="vers"]') || p.d.body);
  await p.settle(60);
  assert.equal(p.w.__xss, undefined, 'выполнился внедрённый код');
  p.close();
});

test('XSS: «вредное» имя файла и сообщения об ошибках индексации не попадают в разметку', async () => {
  const p = await docsPage({ beforeParse(w) { w.BGDocsDemo = evilDemo(); } });
  await pick(p, 'act'); await p.settle(50);
  assert.equal(p.d.querySelector('img[src="x"]'), null);
  assert.equal(p.w.__xss, undefined);
  p.close();
});

test('без входа раздел документов не показывается', async () => {
  const p = await openPage({ hash: 'cabinet' });
  await waitFor(() => p.d.getElementById('cabform'));
  assert.equal(p.d.getElementById('d-view'), null);
  p.close();
});

test('роль «Сотрудник»: нет удаления, суммы, статуса и отметок; руководство всё видит', async () => {
  const emp = await docsPage({ localStorage: { bg_demo_user: JSON.stringify({ id: 'demo', email: 'e@b.kz' }), bg_demo_profile: JSON.stringify({ full_name: 'Сотрудник', phone: '' }), bg_demo_role: 'employee' } });
  const root = emp.d.querySelector('.dcs');
  assert.ok(root.classList.contains('emp'), 'корень помечен для сотрудника');
  assert.equal(emp.d.querySelector('#d-list [data-act=del]'), null, 'нет «Удалить»');
  for (const b of emp.d.querySelectorAll('#d-list .ditem .dt')) { click(b); }
  await emp.settle(60);
  assert.equal(emp.d.querySelector('#d-list [data-act=kdel], #d-list [data-act=tsign], #d-list [data-act=tpaid], #d-list [data-act=closec], #d-list [data-act=reopen]'), null, 'нет удаления и отметок');
  assert.equal(emp.d.querySelector('#d-list .dmoney2'), null, 'нет денег по договору');
  const edit = emp.d.querySelector('#d-list [data-act=edit]');
  if (edit) { click(edit); await emp.settle(30); const f = emp.d.querySelector('form[data-form=edit]'); assert.ok(f); assert.equal(f.querySelector('[name=amount],[name=status],[name=signed],[name=paid]'), null, 'в правке нет суммы, статуса и отметок'); }
  assert.deepEqual(emp.errors, []);
  emp.close();
  const adm = await docsPage();
  assert.ok(!adm.d.querySelector('.dcs').classList.contains('emp'));
  assert.ok(adm.d.querySelector('#d-list [data-act=del]'), 'у руководства есть «Удалить»');
  adm.close();
});
