"""Bakes the patient hands of the bonus mini-games in src/game/minigames/miniShapes.ts.

Uses the pen of make-hand-shapes.py, so every hand has the same finish.
Needs shapely. Run from the repo root: python scripts/make-mini-shapes.py
"""
import json
from pathlib import Path
from shapely.ops import unary_union

pen = {}
exec(Path('scripts/make-hand-shapes.py').read_text(encoding='utf-8').split('# The washing hand')[0], pen)
chain, soft, path, finish = (pen[name] for name in ('chain', 'soft', 'path', 'finish'))


def small(shape):
    """The same three layers for a 64-unit picture."""
    from shapely.affinity import translate
    inner = shape.buffer(-.7)
    glow = inner.difference(translate(inner, .8, .9)).buffer(-.12).buffer(.12)
    return {'skin': path(shape, 3, .5), 'shade': path(shape.difference(translate(shape, -1.5, -1.2)).buffer(-.1).buffer(.1), 2.4, .5), 'light': path(glow, 2.4, .5)}


cuts = {
    # The arm on the cushion, palm down and fingers to the left, far finger first.
    'restLittle': finish(soft(chain((128, 351, 11), (92, 346, 7.8), (76, 350, 7.4), (60, 359, 6.6)))),
    'restRing': finish(soft(chain((122, 357, 12), (78, 351, 8.8), (58, 356, 8.3), (37, 369, 7.4)))),
    'restMiddle': finish(soft(chain((120, 366, 12), (70, 361, 9.4), (48, 367, 8.8), (26, 382, 7.8)))),
    'restIndex': finish(soft(chain((122, 377, 12.5), (78, 375, 9.6), (57, 381, 9), (38, 394, 8)))),
    'restPalm': finish(soft(unary_union([
        chain((262, 370, 27), (216, 369, 23), (192, 368, 25), (152, 367, 28.5)),
        chain((152, 358, 20), (120, 354, 12)), chain((152, 372, 25), (118, 374, 15)),
        chain((176, 380, 16), (144, 391, 12), (116, 398, 9.6), (97, 402, 8.6)),
    ]), 5)),
    'wristHand': small(soft(unary_union([
        chain((33, 31, 9.2), (33, 38, 8.6), (33, 47, 6.7), (33, 53, 6.8)),
        chain((27.5, 29, 3.7), (24.2, 16, 3.3), (22.8, 9.500, 3)), chain((31.5, 28, 3.8), (31.3, 13, 3.4), (31.2, 6.8, 3.1)),
        chain((36.5, 28, 3.7), (38.4, 15, 3.3), (39.4, 9.500, 3)), chain((39.5, 31, 3.5), (44.6, 21, 2.9), (46.8, 16, 2.6)),
        chain((29, 39, 5.4), (19.5, 31.5, 4), (14, 24.5, 3.4)),
    ]), .5, .4)),
}
with open('src/game/minigames/miniShapes.ts', 'w', encoding='utf-8', newline='\n') as out:
    out.write("// Baked by scripts/make-mini-shapes.py. Change the hands there, not here.\nimport type { HandShape } from '../components/handShapes';\n")
    for name, value in cuts.items():
        out.write(f'export const {name}: HandShape = {json.dumps(value)};\n')
