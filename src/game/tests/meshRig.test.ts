import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync } from 'node:fs';
import { ASSETS } from '../../constants/assets';
import type { Bend, PartSpec, Point } from '../../rig/meshStage';
import { type Nurse, NurseColleague, NurseGreeter, type NurseInput } from '../../rig/nurse';
import { PATIENT_PARTS, PatientFigure, type PatientPose } from '../../rig/patient';

const at = (bend: Bend, part: string, x: number, y: number) => {
  const out: Point = [0, 0];
  bend(part, x, y, out, [0, 0]);
  assert.ok(Number.isFinite(out[0]) && Number.isFinite(out[1]), `${part} stays finite`);
  return out;
};
/** Share of mesh cells that turn inside out: a folded cell shows as a tear or a smear. */
function folded(bend: Bend, part: PartSpec) {
  const columns = Math.max(1, Math.ceil(part.w / part.cell)), rows = Math.max(1, Math.ceil(part.h / part.cell));
  const point = (c: number, r: number) => at(bend, part.id, part.x + part.w * c / columns, part.y + part.h * r / rows);
  let bad = 0;
  for (let r = 0; r < rows; r += 1) for (let c = 0; c < columns; c += 1) {
    const a = point(c, r), b = point(c + 1, r), d = point(c, r + 1);
    if ((b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) <= 0) bad += 1;
  }
  return bad / (rows * columns);
}
const play = (nurse: Nurse, seconds: number, input: NurseInput, each?: () => void) => {
  for (let i = 0; i < seconds * 60; i += 1) { nurse.step(1 / 60, input); each?.(); }
};
const nurses = [['greeter', () => new NurseGreeter(), ASSETS.nurseRig], ['colleague', () => new NurseColleague(), ASSETS.nurse2]] as const;

for (const [name, make, art] of nurses) {
  test(`${name}: every mesh part has a picture`, () => {
    for (const id of make().partIds) {
      const url = (art as unknown as Record<string, string>)[id];
      assert.ok(url && existsSync('public' + url), id);
    }
  });

  test(`${name}: no part folds over in any mood, looking anywhere, over a minute`, () => {
    const nurse = make();
    for (const mood of ['calm', 'focused', 'alert', 'celebrate'] as const) for (const look of [undefined, { x: 1, y: 1 }, { x: -1, y: -1 }]) {
      let frame = 0;
      play(nurse, 5, { talking: look === undefined, mood, look, bedside: true, careplan: mood === 'focused' }, () => {
        if (nurse instanceof NurseGreeter && frame === 60) nurse.greet();
        if (frame++ % 30) return;
        for (const part of nurse.parts) {
          // Laughing eyes turn the closed lid upside down on purpose.
          if (nurse.alpha(part.id) > .05 && !part.id.startsWith('closedLash')) assert.equal(folded(nurse.bend, part), 0, `${mood} ${part.id}`);
        }
      });
    }
  });
}

test('arm pictures stay joined at the elbow and wrist while the greeter waves', () => {
  const nurse = new NurseGreeter();
  nurse.greet();
  play(nurse, 2.2, { talking: false, mood: 'calm' }, () => {
    for (const [one, other, x, y] of [['handwearRUpper', 'handwearRForearm', 346, 950], ['handwearRForearm', 'handwearRHand', 250, 690]] as const) {
      const a = at(nurse.bend, one, x, y), b = at(nurse.bend, other, x, y);
      assert.ok(Math.hypot(a[0] - b[0], a[1] - b[1]) < 4, `${one} meets ${other}`);
    }
  });
});

const rest: PatientPose = {
  time: 0, breath: 0, follow: 0, gasp: 0, relief: 0, nod: 0, shake: 0, wince: 0, response: 0, glance: 0, tremor: 0, blink: 0, talk: 0, distress: 0, skin: [1, 1, 1],
};

test('patient: gown and arms move as one surface, planted on the mattress', () => {
  const figure = new PatientFigure();
  for (let i = 0; i < 90; i += 1) figure.set({ ...rest, time: i * 16, breath: 1.7, follow: 1.7, gasp: 1.2, distress: 2 }, false);
  for (const [x, y] of [[730, 420], [810, 450], [900, 540], [760, 560]]) assert.deepEqual(at(figure.bend, 'topwear', x, y), at(figure.bend, 'handwear', x, y));
  const [, shoulder] = at(figure.bend, 'topwear', 730, 390), [, seat] = at(figure.bend, 'handwear', 770, 615);
  assert.ok(shoulder < 387, 'shoulders climb with effort');
  assert.ok(Math.abs(seat - 615) < 1, 'the sleeve does not slide over the blanket');
});

test('patient: still pose is the drawing itself, and no pose folds a part', () => {
  const figure = new PatientFigure();
  figure.set(rest, true);
  for (const id of ['face', 'front-hair', 'topwear']) {
    const [x, y] = at(figure.bend, id, 800, 380);
    assert.ok(Math.hypot(x - 800, y - 380) < 1.5, id);
  }
  const poses: Partial<PatientPose>[] = [{ blink: 1 }, { relief: 1 }, { gasp: 1.4, distress: 2, breath: 1.7 }, { shake: 1, wince: 1, distress: 1 }, { nod: 1, talk: .5, glance: 1.5 }, { glance: -1.5, breath: -1.7 }];
  for (const pose of poses) {
    for (let i = 0; i < 60; i += 1) figure.set({ ...rest, ...pose, time: i * 16 }, false);
    for (const part of [...PATIENT_PARTS.female, ...PATIENT_PARTS.male]) assert.equal(folded(figure.bend, part), 0, `${JSON.stringify(pose)} ${part.id}`);
  }
});
