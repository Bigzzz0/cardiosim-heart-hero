"""Bakes the hand outlines in src/game/components/handShapes.ts.

Each hand is a few chains of circles (x, y, radius), joined, with soft webs between the fingers.
Needs shapely. Run from the repo root: python scripts/make-hand-shapes.py
"""
import json
from shapely.affinity import translate
from shapely.geometry import MultiPoint, Point, Polygon
from shapely.ops import unary_union


def chain(*circles):
    discs = [Point(x, y).buffer(r, 24) for x, y, r in circles]
    return unary_union([MultiPoint([*a.exterior.coords, *b.exterior.coords]).convex_hull for a, b in zip(discs, discs[1:])] or discs)


def soft(shape, web=3.0, corner=2.0):
    return shape.buffer(web, 16).buffer(-web - corner, 16).buffer(corner, 16)


def ring(points, step):
    line = Polygon(points).exterior
    count = max(6, round(line.length / step))
    at = [line.interpolate(i / count, normalized=True) for i in range(count)]
    n = lambda v: f'{v:.1f}'.rstrip('0').rstrip('.').replace('-0.', '-.') if abs(v) >= .05 else '0'
    out, tidy = f'M{n(at[0].x)} {n(at[0].y)}', lambda text: text.replace(' -', '-')
    for i in range(count):
        a, b, c, d = (at[(i + k) % count] for k in (-1, 0, 1, 2))
        # Every joint is smooth, so S leaves out the first handle after the first curve.
        start = '' if i else f'C{n(b.x + (c.x - a.x) / 6)} {n(b.y + (c.y - a.y) / 6)} '
        out += tidy(f'{start or "S"}{n(c.x - (d.x - b.x) / 6)} {n(c.y - (d.y - b.y) / 6)} {n(c.x)} {n(c.y)}')
    return out + 'Z'


def path(shape, step=7.5, least=6.0):
    parts = getattr(shape, 'geoms', [shape])
    return ''.join(ring(p.exterior.coords, step) for p in parts if p.geom_type == 'Polygon' and p.area > least)


def finish(shape, shade=(-3.6, -3.4), light=2.6):
    """Outline, the shaded edge at the lower right, and the lit edge at the upper left."""
    inner = shape.buffer(-light, 12)
    glow = inner.difference(translate(inner, 2.6, 2.8)).buffer(-.45).buffer(.45)
    return {'skin': path(shape), 'shade': path(shape.difference(translate(shape, *shade)).buffer(-.3).buffer(.3), 5.5), 'light': path(glow, 5.5, 4)}


# The washing hand follows BONES in handScrub.ts, so foam and germs still sit on skin.
wash = soft(unary_union([
    soft(unary_union([
        chain((88, 146, 22), (88, 172, 20.5), (88, 214, 21.5)),
        chain((74, 112, 21), (99, 113, 21), (104, 130, 18), (90, 144, 21), (74, 138, 23), (74, 112, 21)),
        chain((66, 142, 15), (49, 124, 12.6), (37, 110, 10.2), (28.5, 99.5, 10.2)),
    ]), 7),
    chain((66, 104, 10), (59, 70, 9.3), (56.2, 56, 9.6), (52.5, 41, 8.7)),
    chain((82, 100, 10), (81, 62, 9.7), (80.5, 45, 10), (80, 27.5, 9.2)),
    chain((99, 102, 10), (102.5, 66, 9.2), (104, 51, 9.5), (105.5, 35.5, 8.6)),
    chain((112, 110, 9.8), (121, 82, 8.2), (125, 72, 8.4), (128.5, 61.5, 7.6)),
]), .7, 1)

cuts = {
    'wash': finish(wash),
    # Four fingers behind the held thing, then the palm and thumb in front of it.
    'pinchLittle': finish(soft(chain((86, 58, 11), (81, 20, 8.6), (62, -5, 7.8), (50, -9, 7)))),
    'pinchRing': finish(soft(chain((80, 50, 12), (67, 6, 9.8), (42, -17, 8.8), (27, -18, 8)))),
    'pinchMiddle': finish(soft(chain((72, 48, 13), (53, 4, 10.2), (26, -15, 9.2), (9, -13, 8.4)))),
    'pinchIndex': finish(soft(chain((64, 52, 13), (40, 14, 10.4), (14, -5, 9.2), (-1, -3, 8.2)))),
    'pinchPalm': finish(soft(unary_union([
        chain((92, 112, 16.5), (84, 98, 17.5), (76, 72, 23), (76, 60, 21)),
        chain((68, 80, 17), (50, 54, 12.6), (32, 32, 10.6), (15, 16, 10), (5, 6, 8.2)),
    ]), 7)),
    'pointLittle': finish(soft(chain((92, 62, 11), (88, 35, 9.4), (80, 38, 8.4)))),
    'pointRing': finish(soft(chain((84, 56, 12), (74, 25, 10.4), (66, 32, 9.2)))),
    'pointMiddle': finish(soft(chain((74, 54, 13), (58, 23, 10.8), (52, 33, 9.6)))),
    'pointPalm': finish(soft(unary_union([
        chain((94, 114, 16.5), (87, 100, 17.5), (78, 72, 23), (74, 62, 20)),
        chain((66, 62, 14), (40, 34, 10.8), (22, 19, 10), (6.5, 6.5, 8.2)),
    ]), 6)),
    'pointThumb': finish(soft(chain((74, 92, 15), (52, 74, 11.6), (40, 58, 9.8), (37, 48, 8.4)))),
}
with open('src/game/components/handShapes.ts', 'w', encoding='utf-8', newline='\n') as out:
    out.write('// Baked by scripts/make-hand-shapes.py. Change the hands there, not here.\nexport type HandShape = { skin: string; shade: string; light: string };\n')
    for name, value in cuts.items():
        out.write(f'export const {name}: HandShape = {json.dumps(value)};\n')
