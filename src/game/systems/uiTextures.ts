// Short original foley for interface actions. Render once per sample rate,
// without downloads, random per-player variation or a dependency on decoding.
export type Texture = 'lift' | 'place' | 'paper' | 'switch';
const length = { lift: .112, place: .084, paper: .21, switch: .042 };

export function makeTexture(kind: Texture, sampleRate: number) {
  const samples = new Float32Array(Math.ceil(length[kind] * sampleRate));
  // Two low-pass envelopes isolate a soft, papery band of noise.
  const coefficient = (hz: number) => 1 - Math.exp(-2 * Math.PI * hz / sampleRate);
  const high = coefficient(kind === 'paper' ? 3600 : 2400);
  const low = coefficient(880);
  let fast = 0;
  let slow = 0;
  let seed = 7351;
  for (let i = 0; i < samples.length; i++) {
    const t = i / sampleRate;
    const x = i / (samples.length - 1);
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const white = seed / 0x80000000 - 1;
    fast += high * (white - fast);
    slow += low * (white - slow);
    const rustle = fast - slow;
    const edge = Math.min(1, t / .002, (1 - x) * 12);
    if (kind === 'paper') {
      // The loose corner of the page catches twice as the slip leaves the tray.
      const fold = Math.sin(Math.PI * x) ** 2 * (.68 + .32 * Math.sin(4 * Math.PI * x));
      samples[i] = edge * .15 * rustle * fold;
    } else if (kind === 'switch') {
      // A short spring click, not a tool confirmation or monitor pitch.
      const spring = Math.sin(2 * Math.PI * t * (1430 - 4800 * t));
      samples[i] = edge * (.085 * spring + .1 * rustle) * (1 - x) ** 4;
    } else {
      // Opposing pitch contours make lifting and setting down feel different
      // without hinting whether the placement will be accepted.
      const lift = kind === 'lift';
      const phase = 2 * Math.PI * t * (lift ? 295 + 1340 * t : 275 - 840 * t);
      const body = Math.sin(phase) + .24 * Math.sin(2.15 * phase);
      const tap = .24 * rustle * Math.exp(-170 * t);
      samples[i] = edge * (.155 * body * (1 - x) ** (lift ? 2 : 4) + tap);
    }
  }
  return samples;
}
