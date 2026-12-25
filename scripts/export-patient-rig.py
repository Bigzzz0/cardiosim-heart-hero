"""Double-resolution patient parts for the animated rig.

The separated PSD (820 x 706) has every hidden area painted in, but at half the size of the
illustrator's own drawing. Each part here takes its outline and hidden areas from the separated
PSD and every pixel the drawing shows from `Patient_แยกเลเยอร์คนไข้.psd` (3840 x 2160).

    pip install psd-tools pillow numpy
    python scripts/export-patient-rig.py --layers <patient_full_layers.psd>
"""
import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
from PIL import Image, ImageChops, ImageDraw
from psd_tools import PSDImage

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/assets/patient-bed'
MANIFEST = ROOT / 'docs/supplied-runtime-assets.json'
RAW = ROOT / 'art/medical-illustration/raw'
HEAD = {
    'back_hair': (-69, -99, 150, 154), 'ears': (-50, -20, 31, 45), 'face': (-68, -104, 141, 159),
    'eyewhite_r': (-4, -22, 28, 13), 'eyewhite_l': (42, -29, 21, 14),
    'irides_r': (-2, -21, 26, 13), 'irides_l': (41, -29, 22, 16),
    'eyelash_r': (-14, -31, 41, 24), 'eyelash_l': (44, -33, 22, 12), 'nose': (36, -33, 19, 42),
    'mouth': (12, 11, 47, 19), 'eyebrow_r': (-11, -42, 38, 17), 'eyebrow_l': (41, -47, 25, 15),
    'front_hair': (-50, -105, 118, 102), 'headwear': (-45, -101, 112, 96),
}
BODY = {'neck': (739, 316, 81, 76), 'topwear': (704, 365, 246, 213), 'handwear': (705, 371, 297, 249)}
PIVOT = (776, 326)
ORIGIN = (1260, 443)  # where the separated PSD sits in the full drawing
LAP = [(1650, 990), (1850, 1000), (1850, 1085), (1640, 1085)]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--layers', type=Path, required=True)
    args = parser.parse_args()
    drawing = next(layer for layer in PSDImage.open(next(RAW.glob('Patient_*.psd'))) if layer.name == 'Layer 10')
    page = Image.new('RGBA', (3840, 2160))
    page.paste(drawing.topil().convert('RGBA'), drawing.bbox[:2])
    page = np.asarray(page).astype(np.float32)
    separated = {layer.name.replace(' ', '_').replace('-', '_'): layer for layer in PSDImage.open(args.layers).descendants()}

    parts = []
    for name, (x, y, w, h) in [*BODY.items(), *((n, (x + PIVOT[0], y + PIVOT[1], w, h)) for n, (x, y, w, h) in HEAD.items())]:
        layer = separated[name]
        art = layer.topil().convert('RGBA')
        big = art.resize((art.width * 2, art.height * 2), Image.LANCZOS)
        box = Image.new('RGBA', (w * 2, h * 2))
        box.paste(big, (layer.left * 2 + ORIGIN[0] - x * 2, layer.top * 2 + ORIGIN[1] - y * 2))
        if name == 'topwear':
            # The separated gown has a hole in the lap, behind the sleeve and hands.
            lap = Image.new('L', box.size)
            ImageDraw.Draw(lap).polygon([(px - x * 2, py - y * 2) for px, py in LAP], fill=255)
            box.putalpha(ImageChops.lighter(box.getchannel('A'), lap))
        parts.append((name, x * 2, y * 2, np.asarray(box).astype(np.float32)))

    records = json.loads(MANIFEST.read_text(encoding='utf-8'))
    known = {record['file']: record for record in records}
    for index, (name, x, y, art) in enumerate(parts):
        h, w = art.shape[:2]
        shown = np.ones((2160, 3840), np.float32)
        for other, ox, oy, above in parts[index + 1:]:
            # Neck, gown and arms move as one surface, so between them the drawing always wins.
            if name in BODY and other in BODY:
                continue
            shown[oy:oy + above.shape[0], ox:ox + above.shape[1]] *= 1 - above[..., 3] / 255
        source = page[y:y + h, x:x + w]
        weight = (shown[y:y + h, x:x + w] * (source[..., 3] / 255))[..., None]
        if name not in BODY:
            weight = weight * np.clip(art[..., 3:] / 255 * 1.6 - .3, 0, 1)
        weight = weight ** 2
        rgb = art[..., :3] * (1 - weight) + source[..., :3] * weight
        result = Image.fromarray(np.dstack([rgb, art[..., 3]]).clip(0, 255).round().astype(np.uint8), 'RGBA')
        file = OUT / f'patient_{name}.webp'
        result.save(file, 'WEBP', quality=90, method=6, alpha_quality=100)
        record = known.get(f'/assets/patient-bed/{file.name}')
        if record:
            record['sha256'] = hashlib.sha256(file.read_bytes()).hexdigest()
        print(file.name, result.size, file.stat().st_size, 'listed' if record else 'not listed')
    MANIFEST.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
