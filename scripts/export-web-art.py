"""Right-sized copies of the large interface pictures, for faster loading.

The reviewed originals stay untouched in public/. Only branding, backdrops,
the guide nurse and the empty room (walls, sky, bed) are listed here; patients, tools,
ECG and exam pictures are not.
Run it again after an original changes, then read the PSNR it prints.
"""
import hashlib
import json
import math
from pathlib import Path

from PIL import Image, ImageChops

ROOT = Path(__file__).resolve().parents[1]
PUBLIC = ROOT / 'public'
MANIFEST = ROOT / 'docs/supplied-runtime-assets.json'
# original, copy, width (None keeps the size), quality
COPIES = [
    ('assets/ui/cardiosim-logo-hd.webp', 'assets/ui/web/cardiosim-logo.webp', 2000, 88),
    ('assets/ui/cover-backdrop.webp', 'assets/ui/web/cover-backdrop.webp', None, 86),
    ('assets/ui/login-backdrop.webp', 'assets/ui/web/login-backdrop.webp', 1920, 84),
    ('assets/ui/login-backdrop.webp', 'assets/ui/web/login-backdrop-wide.webp', None, 84),
    ('assets/environments/patient-room.webp', 'assets/environments/web/patient-room.webp', None, 88),
    ('assets/clinic-motion/bg_sky_clouds.webp', 'assets/clinic-motion/web/bg_sky_clouds.webp', None, 88),
    ('assets/patients/patient-case-02-bed.webp', 'assets/patients/web/patient-case-02-bed.webp', None, 88),
    *((f'assets/nurse-rig/{path.name}', f'assets/nurse-rig/web/{path.name}', None, 92)
      for path in sorted((PUBLIC / 'assets/nurse-rig').glob('*.webp'))),
]


def on_sky(image):
    """Compare what a player sees: colour hidden under full transparency does not count."""
    sky = Image.new('RGBA', image.size, '#cfe8fb')
    sky.alpha_composite(image.convert('RGBA'))
    return sky.convert('RGB')


def psnr(left, right):
    counts = ImageChops.difference(on_sky(left), on_sky(right)).convert('L').histogram()
    mean = sum(value * value * count for value, count in enumerate(counts)) / sum(counts)
    return 99 if mean == 0 else 10 * math.log10(255 * 255 / mean)


def main():
    records = json.loads(MANIFEST.read_text(encoding='utf-8'))
    reviewed = {record['file']: record for record in records}
    before = after = 0
    for source, target, width, quality in COPIES:
        original = PUBLIC / source
        copy = PUBLIC / target
        copy.parent.mkdir(parents=True, exist_ok=True)
        art = Image.open(original)
        if width and width < art.width:
            art = art.convert('RGBA' if 'A' in art.getbands() else 'RGB')
            art = art.resize((width, round(art.height * width / art.width)), Image.LANCZOS)
        art.save(copy, 'WEBP', quality=quality, method=6, alpha_quality=100)
        if copy.stat().st_size >= original.stat().st_size and art.size == Image.open(original).size:
            copy.write_bytes(original.read_bytes())  # already smaller than this encoder can make it
        before += original.stat().st_size
        after += copy.stat().st_size
        print(f'{target}: {original.stat().st_size // 1024} to {copy.stat().st_size // 1024} KB, {psnr(art, Image.open(copy)):.1f} dB')
        reviewed['/' + target] = {**reviewed['/' + source], 'file': '/' + target,
                                  'sha256': hashlib.sha256(copy.read_bytes()).hexdigest()}
    ordered = sorted(reviewed.values(), key=lambda record: records.index(record) if record in records else len(records))
    MANIFEST.write_text(json.dumps(ordered, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
    print(f'{before // 1024} to {after // 1024} KB in {len(COPIES)} pictures')


if __name__ == '__main__':
    main()
