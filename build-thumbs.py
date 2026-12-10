#!/usr/bin/env python3
"""Делает маленькие превью (160 px, WebP) для фото техники: media/equipment/x.jpg -> media/equipment/t/x.webp.
Нужны, чтобы полоса миниатюр не качала полноразмерные фото (было ~250 КБ вместо ~5 КБ на каждую).
Запуск после добавления фото: python build-thumbs.py   (нужен Pillow: pip install pillow)
Если превью для фото нет, сайт сам покажет оригинал, поэтому ничего не ломается."""
import os, sys
from PIL import Image, ImageOps
SRC = 'media/equipment'; W = 160
os.makedirs(os.path.join(SRC, 't'), exist_ok=True)
n = 0
for f in sorted(os.listdir(SRC)):
    name, ext = os.path.splitext(f)
    if ext.lower() not in ('.jpg', '.jpeg', '.png', '.webp'): continue
    out = os.path.join(SRC, 't', name + '.webp')
    src = os.path.join(SRC, f)
    if os.path.exists(out) and os.path.getmtime(out) >= os.path.getmtime(src): continue
    im = ImageOps.exif_transpose(Image.open(src)).convert('RGB')
    h = round(im.height * W / im.width)
    im.resize((W, h), Image.LANCZOS).save(out, 'WEBP', quality=72, method=6)
    n += 1
print('создано превью:', n)
