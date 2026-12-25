/** Lung and heart examples from the course's first edition. Loaded only when a page asks for one. */
export function crackles(ctx: BaseAudioContext, out: AudioNode) {
  const length = ctx.sampleRate * 2;
  const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  // Sporadic pops over faint air.
  for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (Math.random() < .02 ? .8 : .02);
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1200;
  filter.Q.value = 2.5;
  const gain = ctx.createGain(), now = ctx.currentTime;
  gain.gain.setValueAtTime(.25, now);
  gain.gain.linearRampToValueAtTime(.32, now + 1);
  gain.gain.exponentialRampToValueAtTime(.004, now + 2);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(out);
  noise.start(now);
  noise.stop(now + 2);
}

/** S1, S2 and the extra S3. */
export function gallop(ctx: BaseAudioContext, out: AudioNode) {
  for (const [at, hz, length, peak] of [[0, 80, .12, .3], [.25, 95, .1, .25], [.42, 65, .14, .22]]) {
    const start = ctx.currentTime + at;
    const source = ctx.createOscillator();
    source.frequency.setValueAtTime(hz, start);
    source.frequency.exponentialRampToValueAtTime(30, start + length);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(peak, start);
    gain.gain.exponentialRampToValueAtTime(.001, start + length);
    source.connect(gain);
    gain.connect(out);
    source.start(start);
    source.stop(start + length);
  }
}
