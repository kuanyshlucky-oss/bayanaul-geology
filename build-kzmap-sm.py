#!/usr/bin/env python3
"""Делает облегчённую карту для телефонов: content/kzmap.json -> content/kzmap-sm.json
(контуры регионов упрощены алгоритмом Дугласа-Пёкера, файл в несколько раз меньше).
У региона может быть несколько отдельных контуров (острова, анклавы): каждый упрощается сам по себе.
Запуск после изменения kzmap.json: python build-kzmap-sm.py   (потом python build-content.py)"""
import json, os, re
TOL = 0.55  # в единицах карты (ширина 1000): на экране телефона это доли пикселя

def dp(pts, tol):
    if len(pts) < 3: return pts
    keep = [False] * len(pts); keep[0] = keep[-1] = True
    st = [(0, len(pts) - 1)]
    while st:
        a, b = st.pop()
        (x1, y1), (x2, y2) = pts[a], pts[b]
        dx, dy = x2 - x1, y2 - y1; L = (dx * dx + dy * dy) ** .5 or 1e-9
        mi, md = -1, 0
        for i in range(a + 1, b):
            d = abs(dy * pts[i][0] - dx * pts[i][1] + x2 * y1 - y2 * x1) / L
            if d > md: md, mi = d, i
        if md > tol: keep[mi] = True; st += [(a, mi), (mi, b)]
    return [p for p, k in zip(pts, keep) if k]

def ring(pts, tol):
    if len(pts) > 3 and pts[0] == pts[-1]: pts = pts[:-1]
    if len(pts) < 5: return pts
    # замкнутый контур делим по самой дальней от начала точке: иначе начало и конец совпадают и он схлопнется
    k = max(range(len(pts)), key=lambda i: (pts[i][0] - pts[0][0]) ** 2 + (pts[i][1] - pts[0][1]) ** 2)
    return dp(pts[:k + 1], tol)[:-1] + dp(pts[k:] + [pts[0]], tol)[:-1]

def num(v): return ('%.1f' % v).rstrip('0').rstrip('.')

m = json.load(open('content/kzmap.json', encoding='utf-8'))
for r in m['regions']:
    parts = []
    for sub in re.split(r'M', r['d'])[1:]:
        pts = [(float(a), float(b)) for a, b in re.findall(r'(-?[\d.]+),(-?[\d.]+)', sub)]
        xs = [x for x, _ in pts]; ys = [y for _, y in pts]
        size = min(max(xs) - min(xs), max(ys) - min(ys))
        out = ring(pts, min(TOL, size * 0.03))  # маленькие острова упрощаем слабее
        if len(out) >= 3: parts.append('M' + 'L'.join(num(x) + ',' + num(y) for x, y in out) + 'Z')
    r['d'] = ''.join(parts)
json.dump(m, open('content/kzmap-sm.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print('kzmap-sm.json:', os.path.getsize('content/kzmap-sm.json') // 1024, 'KB')
