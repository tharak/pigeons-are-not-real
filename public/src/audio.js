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
      this.out.connect(this.ctx.destination);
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

  tone(type, f0, f1, time, peak, pos, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const o = this.ctx.createOscillator(), g = this.at(pos);
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + time);
    this.env(g, peak, 0.005, time, when);
    o.connect(g);
    o.start(t);
    o.stop(t + time + 0.05);
  }

  hiss(type, freq, time, peak, pos, when = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + when;
    const s = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.at(pos);
    s.buffer = this.noise;
    f.type = type;
    f.frequency.value = freq;
    this.env(g, peak, 0.003, time, when);
    s.connect(f).connect(g);
    s.start(t, Math.random());
    s.stop(t + time + 0.05);
  }

  laser(pos) {
    this.tone('sawtooth', 1500, 190, 0.5, 0.2, pos);
    this.tone('square', 760, 95, 0.45, 0.1, pos);
    this.tone('sawtooth', 62, 48, 0.55, 0.3, pos);
    this.hiss('bandpass', 1500, 0.45, 0.45, pos);
  }

  /** Your own laser charging: call each frame with how full it is. */
  hum(charge) {
    if (!this.ctx || (!charge && !this.humming)) return;
    if (!this.humming) {
      const o = this.ctx.createOscillator(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain();
      o.type = 'sawtooth';
      f.type = 'lowpass';
      g.gain.value = 0;
      o.connect(f).connect(g).connect(this.out);
      o.start();
      this.humming = { o, f, g };
    }
    const { o, f, g } = this.humming, t = this.ctx.currentTime;
    g.gain.setTargetAtTime(charge ? 0.03 + charge * 0.07 : 0, t, 0.03);
    o.frequency.setTargetAtTime(70 + charge * 210, t, 0.03);
    f.frequency.setTargetAtTime(300 + charge * 1700, t, 0.03);
  }

  peck(pos) { this.hiss('bandpass', 1900, 0.03, 0.22, pos); }
  hop(pos) { for (let i = 0; i < 3; i++) this.hiss('bandpass', 700, 0.05, 0.22, pos, i * 0.07); }
  scatter(pos) { for (let i = 0; i < 16; i++) this.hiss('bandpass', 500 + Math.random() * 500, 0.06, 0.35, pos, i * 0.055 + Math.random() * 0.04); }
  squawk(pos) { this.tone('sawtooth', 900, 240, 0.22, 0.2, pos); this.hiss('bandpass', 900, 0.2, 0.3, pos); }
  beep(pos) { this.tone('square', 1700, 1700, 0.07, 0.16, pos); this.tone('square', 2300, 2300, 0.1, 0.16, pos, 0.1); }
  seed() { this.tone('triangle', 660, 990, 0.09, 0.18); }
  empty() { this.hiss('highpass', 3500, 0.02, 0.25); }
  win() { this.tone('triangle', 660, 660, 0.12, 0.3); this.tone('triangle', 880, 880, 0.12, 0.3, null, 0.1); this.tone('triangle', 1320, 1320, 0.3, 0.3, null, 0.2); }
  oops() { this.tone('sawtooth', 220, 205, 0.2, 0.16); this.tone('sawtooth', 175, 130, 0.45, 0.16, null, 0.2); }

  /** A pigeon by itself murmurs; one that joins a call says it clearly: coo-coo. Robots do their best. */
  coo(pos, { call = false, when = 0 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, base = 300 + Math.random() * 90;
    for (const [len, up] of call ? [[0.24, 1.2], [0.4, 1.3]] : [[0.16, 1.1], [0.42, 1.28], [0.22, 1.05]]) {
      const o = this.ctx.createOscillator(), g = this.at(pos, 14);
      const wob = this.ctx.createOscillator(), depth = this.ctx.createGain();
      o.type = pos.robot ? 'square' : 'sine';
      o.frequency.setValueAtTime(base, t + when);
      o.frequency.linearRampToValueAtTime(base * up, t + when + len * 0.5);
      o.frequency.linearRampToValueAtTime(base * 0.94, t + when + len);
      wob.frequency.value = pos.robot ? 70 : 26;
      depth.gain.value = pos.robot ? 60 : 16;
      wob.connect(depth).connect(o.frequency);
      this.env(g, pos.robot ? 0.05 : 0.13, len * 0.4, len * 0.6, when);
      o.connect(g);
      for (const n of [o, wob]) { n.start(t + when); n.stop(t + when + len + 0.05); }
      when += len + 0.05;
    }
  }
}
