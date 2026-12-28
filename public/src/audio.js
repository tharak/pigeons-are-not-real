// Every sound is synthesised; there are no audio files to load.
export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.ear = { x: 0, z: 0, yaw: 0 };
  }

  /** Browsers allow sound only after a click or key press. */
  wake() {
    if (this.ctx) { this.ctx.resume(); return; }
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    try {
      this.ctx = new Ctx();
      this.out = this.ctx.createGain();
      this.out.gain.value = this.muted ? 0 : 0.8;
      // only the loudest moments are held back, so that a bang is loud and not broken
      const limit = new DynamicsCompressorNode(this.ctx, { threshold: -4, knee: 4, ratio: 20, attack: 0.001, release: 0.12 });
      this.out.connect(limit).connect(this.ctx.destination);
      const n = this.ctx.createBuffer(1, this.ctx.sampleRate * 2, this.ctx.sampleRate);
      const d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.noise = n;
      this.city();
    } catch { this.ctx = null; }
  }

  toggle() {
    this.muted = !this.muted;
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ctx.currentTime, 0.03);
    return this.muted;
  }

  city() {
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
    s.buffer = this.noise;
    s.loop = true;
    f.type = 'lowpass';
    f.frequency.value = 260;
    g.gain.value = 0.07;
    s.connect(f).connect(g).connect(this.out);
    s.start();
  }

  /** A gain node placed on the roof: quieter with distance, panned by direction. */
  at(pos, reach = 26) {
    const g = this.ctx.createGain();
    if (!pos) { g.connect(this.out); return g; }
    const dx = pos.x - this.ear.x, dz = pos.z - this.ear.z;
    const d = Math.hypot(dx, dz);
    const vol = this.ctx.createGain();
    vol.gain.value = 1 / (1 + (d / reach) ** 2 * 5);
    const pan = this.ctx.createStereoPanner();
    const right = -dx * Math.cos(this.ear.yaw) + dz * Math.sin(this.ear.yaw);
    pan.pan.value = d > 0.5 ? (right / d) * 0.8 * Math.min(1, d / 4) : 0;
    g.connect(vol).connect(pan).connect(this.out);
    return g;
  }

  env(g, peak, attack, decay, when = 0) {
    const t = this.ctx.currentTime + when;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  tone(type, f0, f1, time, peak, pos, when = 0, reach = 26) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.at(pos, reach);
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + time);
    this.env(g, peak, 0.005, time, when);
    o.connect(g);
    o.start(t);
    o.stop(t + time + 0.05);
  }

  hiss(type, freq, time, peak, pos, when = 0, reach = 26) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.at(pos, reach);
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    this.env(g, peak, 0.003, time, when);
    s.connect(f).connect(g);
    s.start(t, Math.random());
    s.stop(t + time + 0.05);
  }

  /** Black powder: a crack, a thump that carries across the roof, and the city answering. */
  bang(pos) {
    const far = 90;
    this.hiss('highpass', 1800, 0.09, 2.6, pos, 0, far);
    this.hiss('lowpass', 900, 0.55, 4, pos, 0, far);
    this.tone('sine', 150, 34, 0.5, 2, pos, 0, far);
    this.tone('triangle', 82, 28, 0.8, 1.2, pos, 0.01, far);
    for (const [when, loud, freq] of [[0.24, 1, 700], [0.47, 0.7, 520], [0.8, 0.45, 380], [1.25, 0.25, 280]]) this.hiss('lowpass', freq, 0.7, loud, pos, when, far);
  }

  /** The three sounds of loading: ramming twice, then the hammer. */
  ram() { this.hiss('bandpass', 2600, 0.16, 0.16); this.hiss('bandpass', 1100, 0.05, 0.3, null, 0.17); }
  cock() { this.hiss('highpass', 3000, 0.025, 0.4); this.tone('square', 1300, 700, 0.03, 0.09); this.hiss('highpass', 2200, 0.03, 0.45, null, 0.09); }

  peck(pos) { this.hiss('bandpass', 1900, 0.03, 0.22, pos); }
  hop(pos) { for (let i = 0; i < 3; i++) this.hiss('bandpass', 700, 0.05, 0.22, pos, i * 0.07); }
  scatter(pos) { for (let i = 0; i < 16; i++) this.hiss('bandpass', 500 + Math.random() * 500, 0.06, 0.35, pos, i * 0.055 + Math.random() * 0.04); }
  squawk(pos) { this.tone('sawtooth', 900, 240, 0.22, 0.2, pos); this.hiss('bandpass', 900, 0.2, 0.3, pos); }
  seed() { this.tone('triangle', 660, 990, 0.09, 0.18); }
  empty() { this.hiss('highpass', 3500, 0.02, 0.25); }
  win() { this.tone('triangle', 660, 660, 0.12, 0.3); this.tone('triangle', 880, 880, 0.12, 0.3, null, 0.1); this.tone('triangle', 1320, 1320, 0.3, 0.3, null, 0.2); }
  oops() { this.tone('sawtooth', 220, 205, 0.2, 0.16); this.tone('sawtooth', 175, 130, 0.45, 0.16, null, 0.2); }

  /** A pigeon by itself murmurs; one that joins a call says it clearly: coo-coo. */
  coo(pos, { call = false, when = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, base = 300 + Math.random() * 90;
    for (const [len, up] of call ? [[0.24, 1.2], [0.4, 1.3]] : [[0.16, 1.1], [0.42, 1.28], [0.22, 1.05]]) {
      const o = this.ctx.createOscillator(), g = this.at(pos, 14);
      const wob = this.ctx.createOscillator(), depth = this.ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(base, t + when);
      o.frequency.linearRampToValueAtTime(base * up, t + when + len * 0.5);
      o.frequency.linearRampToValueAtTime(base * 0.94, t + when + len);
      wob.frequency.value = 26;
      depth.gain.value = 16;
      wob.connect(depth).connect(o.frequency);
      this.env(g, 0.13, len * 0.4, len * 0.6, when);
      o.connect(g);
      for (const n of [o, wob]) { n.start(t + when); n.stop(t + when + len + 0.05); }
      when += len + 0.05;
    }
  }
}
