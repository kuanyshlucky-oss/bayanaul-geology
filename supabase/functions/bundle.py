#!/usr/bin/env python3
"""Склеивает функцию с её общими файлами в один index.ts (для вставки в редактор Supabase Dashboard).
Запуск: python3 bundle.py  → dist/<функция>.ts"""
import re, pathlib
root = pathlib.Path(__file__).parent
PARTS = {
  'admin-users':    ['admin-users/logic.ts', 'admin-users/index.ts'],
  'index-document': ['_shared/http.ts', '_shared/extract.ts', 'index-document/index.ts'],
  'doc-access':     ['_shared/http.ts', 'doc-access/index.ts'],
}
for name, files in PARTS.items():
    imports, bodies = [], []
    for f in files:
        text = (root / f).read_text()
        keep = []
        for line in text.splitlines():
            if line.startswith('import '):
                if "'./" in line or "'../" in line:
                    continue            # свои файлы уже склеены
                if line not in imports: imports.append(line)
                continue
            keep.append(re.sub(r'^export (default )?', '', line))
        bodies.append(f'// ===== {f} =====\n' + '\n'.join(keep).strip() + '\n')
    header = f'// Собрано из исходников командой `python3 bundle.py`. Не править руками: правьте исходные файлы.\n'
    (root / 'dist' / f'{name}.ts').write_text(header + '\n'.join(imports) + '\n\n' + '\n'.join(bodies))
    print(name, len(imports), 'imports')
