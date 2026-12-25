"""Repair the standing nurse's neck from the illustrator's own picture.

The separated neck and gown carry blocky, torn edges in the collar opening. The full drawing
(image Im5 on artboard 1 of `03_รับข้อมูลผู้ป่วย_แก้.ai`) shows that skin untouched, at the same scale.

    python scripts/export-nurse2-neck.py --drawing <page_0_img_12_Im5.png>
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/assets/nurse-2'
MANIFEST = ROOT / 'docs/supplied-runtime-assets.json'
SIZE = (544, 1210)
ORIGIN = (34, 35)  # the drawing's visible corner inside the separated PSD
BOXES = {'neck': (207, 240), 'topwear': (34, 367), 'face': (177, 124), 'back_hair': (161, 66), 'ears_l': (328, 217)}
# The collar opening and the neck above it, along the middle of the drawn outlines.
OPENING = [(231, 384), (227, 394), (242, 438), (296, 423), (367, 393), (362, 386), (346, 341), (344, 300), (236, 300), (240, 353), (249, 372)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--drawing', type=Path, required=True)
    drawing = Image.open(parser.parse_args().drawing).convert('RGBA')
    page = Image.new('RGBA', SIZE)
    page.paste(drawing.crop(drawing.getchannel('A').getbbox()), ORIGIN)
    layers = {}
    for name, at in BOXES.items():
        layers[name] = Image.new('RGBA', SIZE)
        layers[name].paste(Image.open(OUT / f'{name}.webp').convert('RGBA'), at)
    opening = Image.new('L', (SIZE[0] * 4, SIZE[1] * 4))
    ImageDraw.Draw(opening).polygon([(x * 4, y * 4) for x, y in OPENING], fill=255)
    opening = np.asarray(opening.resize(SIZE, Image.LANCZOS)).astype(np.float32) / 255
    for name in ('face', 'back_hair', 'ears_l'):
        cover = layers[name].getchannel('A').filter(ImageFilter.MaxFilter(5))
        opening = opening * (1 - np.asarray(cover).astype(np.float32) / 255)
    skin, source = opening[..., None], np.asarray(page).astype(np.float32)
    neck, gown = (np.asarray(layers[name]).astype(np.float32) for name in ('neck', 'topwear'))
    neck = neck * (1 - skin) + source * skin
    gown = np.dstack([gown[..., :3], gown[..., 3] * (1 - opening)])
    records = json.loads(MANIFEST.read_text(encoding='utf-8'))
    for name, art in (('neck', neck), ('topwear', gown)):
        file = OUT / f'{name}.webp'
        width, height = Image.open(file).size
        x, y = BOXES[name]
        Image.fromarray(art.clip(0, 255).round().astype(np.uint8), 'RGBA').crop((x, y, x + width, y + height)).save(file, 'WEBP', quality=92, method=6, alpha_quality=100)
        for record in records:
            if record['file'] == f'/assets/nurse-2/{file.name}':
                record['sha256'] = hashlib.sha256(file.read_bytes()).hexdigest()
                print(file.name, file.stat().st_size, 'listed')
    MANIFEST.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
