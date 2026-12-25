import { easeUnit } from './bedsideMotion';

/** Pure poses for the patient's face and body. All ages are in milliseconds. */
const pulse = (age: number, start: number, length: number) => {
  const t = (age - start) / length;
  return t <= 0 || t >= 1 ? 0 : Math.sin(Math.PI * t) ** 2;
};

/** "Not there": two shrinking head shakes and a short wince. */
export function refusalPose(age: number) {
  if (age <= 0 || age >= 720) return { shake: 0, wince: 0 };
  return { shake: Math.sin(age / 720 * Math.PI * 4) * (1 - age / 720), wince: pulse(age, 0, 720) };
}

/** One deeper, hurried breath between the ordinary ones. */
export function gaspPose(age: number) {
  return pulse(age, 0, 620) + .55 * pulse(age, 560, 520);
}

/** Relief once treatment works: a long exhale, then the head settles back. */
export function reliefPose(age: number) {
  return age <= 0 || age >= 2600 ? 0 : easeUnit(age / 700) * (1 - easeUnit((age - 1500) / 1100));
}

/** Where the patient is looking when nobody is talking: -1 away, 1 towards the nurse. Repeats every 9 s. */
export function idleGlance(time: number) {
  const at = ((time % 9000) + 9000) % 9000;
  const look = (start: number, end: number) => easeUnit((at - start) / 220) * (1 - easeUnit((at - end) / 260));
  return look(1700, 3300) - look(5200, 6400);
}

/** A bead of sweat gathers, runs down and fades. `t` is its own 0 to 1 cycle. */
export function sweatDrop(t: number) {
  if (t < 0 || t >= .72) return { size: 0, run: 0, alpha: 0 };
  return { size: easeUnit(t / .22), run: easeUnit((t - .3) / .42), alpha: 1 - easeUnit((t - .56) / .16) };
}
