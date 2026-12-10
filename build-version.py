#!/usr/bin/env python3
"""Дописывает к ссылкам на свои js/css в index.html (и к подгружаемым docs/admin/autofill в js/cabinet.js)
отпечаток содержимого: ?v=xxxxxxxx. Так телефон сразу берёт свежий файл после обновления сайта,
а не держит старый из кэша (GitHub Pages разрешает кэш на 10 минут).
Запуск после ЛЮБОЙ правки js/ или css/ перед загрузкой на сайт: python build-version.py
(тест tests/front/static.test.mjs проверяет, что отпечатки актуальны)."""
import hashlib, re

def h(path):
    b = open(path, 'rb').read().replace(b'\r\n', b'\n')
    return hashlib.md5(b).hexdigest()[:8]

def rw(path, fn):
    raw = open(path, 'rb').read()
    s = raw.decode('utf-8')
    out = fn(s)
    if out != s: open(path, 'wb').write(out.encode('utf-8'))

# 1) js/cabinet.js: подгружаемые вкладки
rw('js/cabinet.js', lambda s: re.sub(r"'js/(docs|admin|autofill)\.js(\?v=[0-9a-f]+)?'", lambda m: "'js/%s.js?v=%s'" % (m.group(1), h('js/%s.js' % m.group(1))), s))
# 2) index.html: свои скрипты и стили
rw('index.html', lambda s: re.sub(r'(?m)^(<script src="|<link rel="stylesheet" href=")((?:js|css)/[\w.-]+\.(?:js|css))(\?v=[0-9a-f]+)?(")',
    lambda m: m.group(1) + m.group(2) + '?v=' + h(m.group(2)) + m.group(4), s))
print('версии обновлены')
