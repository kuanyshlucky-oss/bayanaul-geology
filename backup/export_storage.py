#!/usr/bin/env python3
"""Скачивает все файлы из хранилища Supabase (бакет documents) в папку.
Нужны переменные: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY. Использование: export_storage.py <папка> [бакет]"""
import json, os, sys, urllib.request, urllib.parse

url = os.environ['SUPABASE_URL'].rstrip('/')
key = os.environ['SUPABASE_SERVICE_ROLE_KEY']
out = sys.argv[1]
bucket = sys.argv[2] if len(sys.argv) > 2 else 'documents'
H = {'Authorization': 'Bearer ' + key, 'apikey': key}

def req(path, data=None):
    r = urllib.request.Request(url + path, data=json.dumps(data).encode() if data is not None else None,
                               headers={**H, **({'Content-Type': 'application/json'} if data is not None else {})})
    return urllib.request.urlopen(r, timeout=120)

def walk(prefix=''):
    off = 0
    while True:
        items = json.load(req('/storage/v1/object/list/' + bucket, {'prefix': prefix, 'limit': 100, 'offset': off,
                                                                    'sortBy': {'column': 'name', 'order': 'asc'}}))
        for it in items:
            p = prefix + it['name']
            if it.get('id') is None:           # папка
                yield from walk(p + '/')
            else:
                yield p
        if len(items) < 100:
            break
        off += 100

n = size = 0
for p in walk():
    dest = os.path.join(out, p)
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    with req('/storage/v1/object/' + bucket + '/' + urllib.parse.quote(p)) as r, open(dest, 'wb') as f:
        while True:
            b = r.read(1 << 20)
            if not b:
                break
            f.write(b); size += len(b)
    n += 1
print(f'Файлов скачано: {n}, {size/1048576:.1f} МБ')
