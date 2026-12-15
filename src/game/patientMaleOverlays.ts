import type Phaser from 'phaser';

// Both renderers use the same paths in neck-pivot coordinates. Keep the temple
// behind the sideburn and leave the ear, animated eyes and mouth uncovered.
export const MALE_HAIR_BOX = { dx: -83, dy: -124, width: 168, height: 151 } as const;
export const MALE_FACIAL_BOX = { dx: -20, dy: -61, width: 94, height: 100 } as const;

type Mark = { d:string; fill?:string; stroke?:string; width?:number; opacity?:number };
type Bounds = { dx:number; dy:number; width:number; height:number };

const hair: Mark[] = [
  // Short, swept-back silver hair with a recessed hairline.
  {
    d: 'M-48 15 Q-58 10 -63 -3 L-63 2 Q-74 -15 -73 -33 L-77 -28 Q-78 -53 -67 -68 L-73 -65 Q-65 -82 -48 -91 L-54 -91 Q-40 -104 -19 -105 Q-8 -112 11 -110 L6 -114 Q25 -115 41 -105 Q60 -101 68 -87 L73 -87 L71 -82 Q80 -68 73 -52 L69 -44 Q68 -57 60 -67 Q52 -78 37 -78 Q20 -76 9 -78 Q-8 -78 -20 -60 Q-27 -51 -28 -36 L-25 -39 Q-24 -25 -28 -15 L-29 -3 L-34 -3 Q-35 -13 -41 -13 Q-49 -14 -48 -3 Q-48 8 -44 14 Z',
    fill:'#c8cbd0',stroke:'#424852',width:1.85,
  },
  { d:'M-71 -48 Q-64 -67 -46 -76 Q-53 -63 -50 -52 Q-43 -72 -28 -77 Q-41 -59 -37 -47 Q-29 -63 -13 -72 Q-33 -50 -30 -30 L-26 -35 L-31 -8 Q-34 -21 -45 -20 Q-58 -18 -52 5 Q-64 -12 -60 -31 L-66 -24 Q-66 -42 -56 -54 L-70 -42Z',fill:'#89929e',opacity:.82 },
  { d:'M-68 -67 Q-48 -94 -20 -95 L-35 -88 Q-17 -91 1 -98 Q-12 -91 -17 -83 Q-35 -84 -48 -72 L-42 -80 Q-57 -78 -68 -67Z',fill:'#e9eaec' },
  { d:'M-44 -94 Q-25 -103 -10 -101 Q7 -112 26 -106 L14 -105 Q38 -104 49 -96 L42 -97 Q65 -92 70 -77 Q56 -89 39 -89 L44 -86 Q21 -85 6 -90 Q-9 -95 -23 -95 L-15 -98 Q-29 -98 -44 -94Z',fill:'#f4f4f3' },
  { d:'M-22 -71 Q-8 -88 8 -86 C25 -83 43 -88 56 -80 Q45 -84 36 -82 Q24 -80 9 -81 Q-7 -83 -22 -71Z M63 -82 Q73 -74 72 -58 Q70 -69 63 -75Z',fill:'#818a96' },
  { d:'M-63 -13 Q-70 -30 -61 -43 M-57 -24 Q-56 -40 -46 -50 M-43 -27 Q-47 -37 -42 -51 M-37 -24 L-34 -36 M-52 -57 Q-45 -76 -25 -82 M-61 -69 Q-50 -82 -36 -85 M-24 -99 Q-6 -107 15 -101 M-17 -91 Q-2 -100 23 -95 M33 -98 Q55 -98 64 -86 M19 -86 Q39 -88 52 -85 M53 -82 Q66 -77 70 -64',stroke:'#646d78',width:1.25,opacity:.85 },
  { d:'M-68 -37 Q-63 -52 -52 -60 M-54 -31 Q-53 -46 -44 -57 M-45 -60 Q-36 -76 -22 -78 M-36 -49 Q-30 -64 -21 -68 M-7 -89 Q7 -94 25 -90 M48 -92 Q58 -90 65 -82',stroke:'#fafafa',width:2.1,opacity:.86 },
];

const facial: Mark[] = [
  { d:'M-2 -51 Q9 -56 25 -53 M13 -59 Q24 -57 38 -60 M41 -55 Q52 -58 58 -55 M-12 -14 L-17 -15 M-10 -11 L-15 -8 M2 -6 Q12 -4 20 -10 M46 -12 Q55 -10 62 -16 M21 0 Q14 5 14 15 M57 2 Q62 5 62 11 M29 28 Q39 31 47 27',stroke:'#ab8171',width:1.05,opacity:.6 },
  // Feathered brows, following the angle of the original eyelids.
  { d:'M-11 -30 Q-6 -39 8 -40 Q17 -41 25 -37 L22 -34 L23 -33 Q12 -35 3 -33 L5 -35 Q-4 -34 -11 -30 Z M40 -39 L43 -43 Q58 -49 66 -40 Q58 -43 51 -40 L53 -42 L42 -37Z',fill:'#646366',stroke:'#524c4c',width:.6 },
  { d:'M-5 -34 L4 -37 M5 -36 L13 -38 M13 -36 L19 -36 M45 -41 L51 -43 M53 -43 L59 -43',stroke:'#aaa9a9',width:1.05 },
  // The two halves of the moustache sit between the nose and the speaking lip.
  { d:'M42 7 Q47 4 52 6 Q58 7 61 15 L56 13 L57 15 Q49 14 42 10 Q38 13 30 14 L31 12 Q26 15 20 15 Q25 7 32 6 Q38 5 42 7 Z',fill:'#9e9fa2',stroke:'#625b58',width:1.05 },
  { d:'M25 13 L30 9 M30 12 L34 8 M35 11 L38 8 M46 8 L49 11 M50 8 L54 12 M54 9 L58 13',stroke:'#e1dfdc',width:1.2 },
];

function svgBody(marks:Mark[]) {
  return marks.map(({d,fill='none',stroke='none',width=1,opacity=1}) =>
    `<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" opacity="${opacity}" stroke-linejoin="round" stroke-linecap="round"/>`
  ).join('');
}

export const MALE_HAIR_SVG_BODY = svgBody(hair);
export const MALE_FACIAL_SVG_BODY = svgBody(facial);

export function registerMalePatientTextures(scene: Phaser.Scene) {
  function draw(key:string, box:Bounds, marks:Mark[]) {
    if (scene.textures.exists(key)) return;
    const texture = scene.textures.createCanvas(key, box.width * 2, box.height * 2);
    if (!texture) return;
    const ctx = texture.getContext();
    ctx.save();
    ctx.scale(2,2);
    ctx.translate(-box.dx,-box.dy);
    ctx.lineJoin = ctx.lineCap = 'round';
    for (const {d,fill,stroke,width=1,opacity=1} of marks) {
      const path = new Path2D(d);
      ctx.globalAlpha = opacity;
      if (fill) { ctx.fillStyle = fill; ctx.fill(path); }
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(path); }
    }
    ctx.restore();
    texture.refresh();
  }
  draw('pb-male-hair', MALE_HAIR_BOX, hair);
  draw('pb-male-facial', MALE_FACIAL_BOX, facial);
}
