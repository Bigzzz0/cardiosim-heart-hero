"""Hair, brows, moustache and stubble for the man in Case 2.

The supplied patient is drawn once, with a woman's hair. These parts are painted to fit that
same face: swept-back locks, brows, moustache and stubble built from tapering strokes, so they
grow out of the skin instead of lying on it.

    pip install pillow
    python scripts/export-male-patient.py
"""
import hashlib
import json
import math
import random
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'public/assets/patient-bed'
MANIFEST = ROOT / 'docs/supplied-runtime-assets.json'
SCALE, SMOOTH = 2, 4  # art pixels per artboard unit, and supersampling while painting
# Boxes are measured from the neck joint, as in src/rig/patient.ts.
BACK, FRONT = (-76, -66, 50, 94), (-80, -120, 152, 130)
BROW_R, BROW_L = (-16, -48, 46, 26), (37, -52, 32, 24)
FACIAL = (-44, -12, 118, 72)
INK, SILVER = (74, 76, 84), (226, 228, 231)


def curve(points, t):
    """A point on a Bezier curve of any degree."""
    while len(points) > 1:
        points = [(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t) for a, b in zip(points, points[1:])]
    return points[0]


class Brush:
    def __init__(self, box):
        self.box = box
        self.k = SCALE * SMOOTH
        self.image = Image.new('RGBA', (box[2] * self.k, box[3] * self.k))

    def at(self, p):
        return ((p[0] - self.box[0]) * self.k, (p[1] - self.box[1]) * self.k)

    def hair(self, points, width, colour, alpha=255, root=.35):
        """One stroke: thin at the root, full in the middle, a point at the tip."""
        steps = 14
        left, right = [], []
        for i in range(steps + 1):
            t = i / steps
            x, y = self.at(curve(points, t))
            ax, ay = self.at(curve(points, max(0, t - .02)))
            bx, by = self.at(curve(points, min(1, t + .02)))
            length = math.hypot(bx - ax, by - ay) or 1
            half = width * self.k / 2 * (root + (1 - root) * math.sin(math.pi * min(1, t * 1.2 + .1)) if t < .5 else max(0, 1 - ((t - .5) * 2) ** 1.8))
            nx, ny = -(by - ay) / length * half, (bx - ax) / length * half
            left.append((x + nx, y + ny))
            right.append((x - nx, y - ny))
        outline = left + right[::-1]
        x0, y0 = (max(0, math.floor(min(p[i] for p in outline)) - 1) for i in (0, 1))
        x1, y1 = (min(self.image.size[i], math.ceil(max(p[i] for p in outline)) + 2) for i in (0, 1))
        if x1 <= x0 or y1 <= y0:
            return
        stroke = Image.new('RGBA', (x1 - x0, y1 - y0), (*colour, 0))
        ImageDraw.Draw(stroke).polygon([(x - x0, y - y0) for x, y in outline], fill=(*colour, alpha))
        self.image.alpha_composite(stroke, (x0, y0))

    def shade(self, points, colour, alpha, blur):
        """Soft colour under the hairs, where skin darkens between the roots."""
        soft = Image.new('L', self.image.size)
        ImageDraw.Draw(soft).polygon([self.at(p) for p in points], fill=alpha)
        soft = soft.resize((soft.width // 4, soft.height // 4)).filter(ImageFilter.GaussianBlur(blur * self.k / 4)).resize(soft.size)
        layer = Image.new('RGBA', self.image.size, (*colour, 0))
        layer.putalpha(soft)
        self.image = Image.alpha_composite(self.image, layer)

    def done(self):
        return self.image.resize((self.box[2] * SCALE, self.box[3] * SCALE), Image.LANCZOS)


def mixed(rng, a, b):
    t = rng.random()
    return tuple(round(p + (q - p) * t) for p, q in zip(a, b))


def combed(u, t):
    """Where a lock lies: u runs from the top of the forehead (0) to the temple (1), t from root to tip."""
    root = curve([(63, -60), (44, -78), (6, -74), (-12, -42), (-25, -14)], u)
    tip = curve([(-38, -92), (-66, -80), (-72, -34), (-58, 3)], u)
    rise = 50 * (1 - u) ** 1.15 + 6
    return curve([root, (root[0] * .5 + tip[0] * .5 + 9 * (1 - u), (root[1] + tip[1]) / 2 - rise), tip], t)


def lock(u, begin, end, bend=0.0):
    ts = [begin + (end - begin) * i / 4 for i in range(5)]
    return [combed(min(1, max(0, u + bend * t)), t) for t in ts]


def through(points):
    """A Bezier that passes close to five points of a lock."""
    p0, p1, p2, p3, p4 = points
    return [p0, tuple(2 * v - (a + b) / 2 for v, a, b in zip(p1, p0, p2)), p2, tuple(2 * v - (a + b) / 2 for v, a, b in zip(p3, p2, p4)), p4]


def front_hair():
    rng = random.Random(21)
    brush = Brush(FRONT)
    # A soft shadow on the skin along the hairline roots the hair in the forehead.
    brush.shade([combed(i / 20, 0) for i in range(21)] + [combed(i / 20, .16) for i in range(20, -1, -1)], (150, 128, 122), 120, 2)
    locks = []
    for i in range(30):
        u = (i + rng.uniform(.1, .9)) / 30
        locks.append((u, rng.uniform(0, .05), rng.uniform(.95, 1.07), rng.uniform(-.09, .04), rng.uniform(9, 14)))
    # Sideburn: short hairs that thin out in front of the ear.
    for i in range(22):
        k = rng.random()
        x = -30 + k * 9
        brush.hair([(x + 2, -26), (x + 1.4, -14), (x + .4 - k * 1.5, 1 - k * 11 + rng.uniform(-2, 2))], rng.uniform(1, 1.9), mixed(rng, (122, 127, 137), (200, 203, 209)), 235)
    # The contour is as heavy as the lines of the face.
    crown = [combed(0, i / 24) for i in range(25)] + [combed(i / 24, 1) for i in range(25)]
    # It follows every lock, so the ends break it up, and it fades out before the hairline.
    skin, brush.image = brush.image, Image.new('RGBA', brush.image.size)
    ImageDraw.Draw(brush.image).line([brush.at(p) for p in crown[4:]], fill=(52, 52, 58, 255), width=round(3 * brush.k), joint='curve')
    for u, begin, end, bend, width in locks:
        brush.hair(through(lock(u, begin, end + .012, bend)), width + 3.2, (52, 52, 58))
    fade = Image.new('L', brush.image.size, 255)
    ImageDraw.Draw(fade).polygon([brush.at(p) for p in [(76, -52), *(combed(.05 + i * .95 / 24, .2) for i in range(25)), (-20, 12), (76, 12)]], fill=0)
    brush.image.putalpha(ImageChops.multiply(brush.image.getchannel('A'), fade))
    brush.image = Image.alpha_composite(skin, brush.image)
    draw = ImageDraw.Draw(brush.image)
    draw.polygon([brush.at(p) for p in [combed(i / 24, .06) for i in range(24, -1, -1)] + crown], fill=(158, 163, 172, 255))
    for u, begin, end, bend, width in sorted(locks, key=lambda item: -item[0]):
        # Light falls from the window on the right: silver on top, steel over the ear.
        shine = (1 - u) ** .8
        level = min(1, max(0, shine + rng.uniform(-.13, .13)))
        tone = tuple(round(low + (high - low) * level) for low, high in zip((136, 142, 152), (236, 238, 241)))
        path = through(lock(u, begin, end, bend))
        brush.hair(path, width, tone)
        brush.hair(through(lock(u + .013, begin + .03, end - .1, bend)), 1.3, (96, 101, 111), 200)
        if rng.random() < .75:
            brush.hair(through(lock(u - .008, begin + .12, end - .3, bend)), rng.uniform(1.6, 3), (250, 250, 251), round(110 + 110 * shine))
    # Loose fine hairs at the forehead and in front of the ear.
    for i in range(26):
        u = (i + rng.random()) / 26
        brush.hair(through(lock(u, -.035 - rng.random() * .025, .22, 0)), rng.uniform(.8, 1.3), mixed(rng, (108, 112, 121), (206, 209, 214)), 225)
    # The lowest locks fall behind the ear and into the nape.
    for i in range(26):
        x, y = combed(1, .12 + .84 * (i + rng.random()) / 26)
        dark = i % 4 == 0
        brush.hair([(x + 9, y - 9), (x + 2, y - 5), (x - 3, y + rng.uniform(1.5, 5))], 1.1 if dark else rng.uniform(1.8, 3), (98, 103, 113) if dark else mixed(rng, (142, 147, 157), (184, 188, 196)), 235)
    return brush.done()


def back_hair():
    rng = random.Random(4)
    brush = Brush(BACK)
    # Short at the nape: the outline tucks in behind the ear.
    nape = [(-56, -26), (-67, -4), (-58, 14), (-41, 21)]
    edge = [curve(nape, i / 24) for i in range(25)]
    draw = ImageDraw.Draw(brush.image)
    draw.line([brush.at(p) for p in edge], fill=(52, 52, 58, 255), width=round(3.6 * brush.k), joint='curve')
    draw.polygon([brush.at(p) for p in [*edge, (-30, 16), (-30, -26)]], fill=(140, 145, 155, 255))
    for i in range(30):
        t = (i + rng.random()) / 30
        x, y = curve(nape, t)
        dark = i % 3 == 0
        shift = rng.uniform(1.5, 12)
        brush.hair([(x + shift + 5, y - 22), (x + shift, y - 9), (x + shift * .7 + t * 2, y + .5 - shift * .1)], rng.uniform(.9, 1.4) if dark else rng.uniform(2, 3.6),
                   (92, 97, 107) if dark else mixed(rng, (142, 147, 157), (196, 200, 207)), 235)
    return brush.done()


def brow(box, spine, thickness, seed):
    rng = random.Random(seed)
    brush = Brush(box)
    line = [(curve(spine, t / 12), math.sin(math.pi * min(1, t / 12 * .82 + .14)) * thickness * .5) for t in range(13)]
    brush.shade([(x, y - half) for (x, y), half in line] + [(x, y + half) for (x, y), half in reversed(line)], (104, 100, 104), 205, .55)
    for i in range(46):
        t = (i + rng.random()) / 46 * .88
        x, y = curve(spine, t)
        half = math.sin(math.pi * min(1, t * .82 + .14)) * thickness * .5
        ahead = curve(spine, min(1, t + .2))
        y += rng.uniform(-.75, .6) * half
        end = (ahead[0], ahead[1] + rng.uniform(-.4, .4) * half)
        brush.hair([(x, y + .5), ((x + end[0]) / 2, (y + end[1]) / 2 - .9), end], rng.uniform(.6, 1.1), mixed(rng, INK, (128, 129, 137)) if i % 3 else mixed(rng, (176, 178, 184), SILVER), 225)
    return brush.done()


def facial():
    rng = random.Random(12)
    brush = Brush(FACIAL)
    # Age lines carry the painted face's own soft brown.
    for line, width in [([(-13, -9), (-17, -8), (-20, -4)], .9), ([(23, 1), (16, 5), (15, 14)], .9), ([(59, 3), (63, 6), (63, 11)], .8)]:
        brush.hair(line, width, (165, 124, 108), 150)
    # Two days of stubble along the jaw.
    jaw = [(-26, 12), (-20, 26), (4, 46), (33, 52), (52, 44), (64, 24)]
    cheek = [(62, 22), (50, 32), (32, 35), (10, 30), (-10, 18), (-24, 8)]
    brush.shade(jaw + cheek, (150, 146, 150), 78, 3)
    for _ in range(230):
        t, up = rng.random(), rng.random() ** 1.5
        a, b = curve([(-25, 14), (-14, 40), (30, 66), (56, 44), (64, 26)], t), curve([(-23, 8), (-4, 24), (30, 42), (52, 34), (61, 22)], t)
        x, y = a[0] + (b[0] - a[0]) * up, a[1] + (b[1] - a[1]) * up
        brush.hair([(x, y), (x + rng.uniform(-.4, .8), y + rng.uniform(1.2, 2.2))], rng.uniform(.4, .7), mixed(rng, (120, 118, 122), (190, 190, 194)), 135)
    # The moustache hangs from under the nose, over the upper lip, and thins out at the ends.
    brush.shade([(43, 5), (30, 7), (17, 15), (15, 19), (30, 16), (43, 13), (54, 15), (62, 17), (59, 10), (50, 6)], (120, 114, 116), 170, 1.1)
    for depth in range(3):
        for side, count, tip in ((-1, 62, (15, 20)), (1, 42, (62, 18))):
            for i in range(count):
                t = (i + rng.random()) / count
                x = 43.5 + side * t * (21 if side < 0 else 11)
                y = 6 + t * t * 5 + depth * 1.6 + rng.uniform(-.7, .9)
                drop = 8.2 - depth * 1.5 - t * 1.6
                out = side * (1.2 + t * (6.4 if side < 0 else 4.4))
                end = (x + out + rng.uniform(-.7, .7), min(y + drop, 17.6 + t * 3.4) + rng.uniform(-.9, .7))
                shades = ((92, 92, 100), (138, 141, 149)) if depth == 0 else ((140, 143, 151), (206, 208, 213)) if depth == 1 else ((196, 199, 205), (243, 243, 244))
                if depth == 2 and rng.random() < .45:
                    continue
                brush.hair([(x, y), (x + out * .25, y + drop * .55), end], rng.uniform(.8, 1.4), mixed(rng, *shades), 235, .5)
    return brush.done()


def main():
    records = json.loads(MANIFEST.read_text(encoding='utf-8'))
    known = {record['file']: record for record in records}
    drawing = known['/assets/patient-bed/patient_front_hair.webp']
    parts = {
        'back_hair': back_hair(), 'front_hair': front_hair(), 'facial': facial(),
        'eyebrow_r': brow(BROW_R, [(24, -35.5), (13, -41), (-3, -41), (-11.5, -30)], 5.6, 5),
        'eyebrow_l': brow(BROW_L, [(42.5, -36), (49, -43.5), (57, -45.5), (64, -41)], 5, 6),
    }
    for name, image in parts.items():
        file = OUT / f'patient_male_{name}.webp'
        image.save(file, 'WEBP', quality=90, method=6, alpha_quality=100)
        path = f'/assets/patient-bed/{file.name}'
        if path not in known:
            known[path] = {**drawing, 'file': path}
            records.insert(records.index(drawing), known[path])
        known[path]['sha256'] = hashlib.sha256(file.read_bytes()).hexdigest()
        known[path]['note'] = 'Painted to fit the supplied face by scripts/export-male-patient.py'
        print(file.name, image.size, file.stat().st_size)
    MANIFEST.write_text(json.dumps(records, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
