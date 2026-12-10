/* Общие мелкие функции для всех скриптов сайта (раньше копировались в app/cabinet/docs/admin).
   Подключается в index.html раньше остальных: window.BGU = { $, esc, note }. */
(function () {
  'use strict';
  window.BGU = {
    /** Элемент по id. */
    $: (id) => document.getElementById(id),
    /** Экранирует текст для вставки в HTML и в значения атрибутов. */
    esc: (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])),
    /** Пишет сообщение в элемент (класс err, при good — зелёное). Пустой элемент игнорируется. */
    note: (el, t, good) => { if (!el) return; el.textContent = t || ''; el.className = 'err' + (good ? ' good' : ''); },
  };
})();
