// Turns snapshots into smooth motion: other birds are shown a few ticks in the
// past, between two known positions; your own is predicted ahead of the server.
import { TICK_RATE } from '../shared/config.js';
import { angleDiff, clamp, lerp } from '../shared/math.js';
import { BODY_KEYS, newBody, stepBody, visibleState } from '../shared/physics.js';

export class Timeline {
  constructor(delay) {
    this.delay = delay;
    this.snaps = [];
    this.now = 0; // the tick being shown
    this.age = 0;
  }

  push(snap) {
    this.snaps.push({ k: snap.k, birds: new Map(snap.birds.map((b) => [b[0], b])) });
    if (this.snaps.length > 30) this.snaps.shift();
    this.age = 0;
    if (this.snaps.length === 1) this.now = snap.k - this.delay;
  }

  advance(dt) {
    if (!this.snaps.length) return;
    this.age = Math.min(this.age + dt * TICK_RATE, 6);
    this.now += dt * TICK_RATE;
    const err = this.snaps.at(-1).k + this.age - this.delay - this.now;
    this.now += Math.abs(err) > 12 ? err : err * Math.min(1, dt * 3);
  }

  /** Calls fn(id, look, x, y, z, yaw, state, charge) for each bird on the roof right now. */
  each(fn) {
    const s = this.snaps;
    if (!s.length) return;
    let i = s.length - 1;
    while (i > 0 && s[i - 1].k > this.now) i--;
    const b = s[i], a = s[Math.max(0, i - 1)];
    const t = b.k === a.k ? 1 : clamp((this.now - a.k) / (b.k - a.k), 0, 1);
    for (const [id, q] of b.birds) {
      const p = a.birds.get(id) || q;
      fn(id, q[1], lerp(p[2], q[2], t), lerp(p[3], q[3], t), lerp(p[4], q[4], t),
        p[5] + angleDiff(p[5], q[5]) * t, t < 0.5 ? p[6] : q[6], lerp(p[7] || 0, q[7] || 0, t));
    }
  }
}

export class Predictor {
  constructor() {
    this.id = 0;
    this.seq = 0;
    this.body = null;
    this.prev = newBody();
    this.pending = [];
    this.off = [0, 0, 0]; // correction still being blended away
  }

  /** Take the server's word, then replay what it has not seen yet. */
  accept(me, food) {
    const fresh = me.id !== this.id;
    this.id = me.id;
    if (!me.id) { this.body = null; this.pending = []; return fresh; }
    const old = this.body;
    const body = {};
    BODY_KEYS.forEach((k, i) => { body[k] = me.body[i]; });
    this.pending = fresh ? [] : this.pending.filter((q) => q.s > me.ack);
    for (const q of this.pending) stepBody(body, q.cmd, food);
    this.body = body;
    if (fresh || !old) {
      this.prev = { ...body };
      this.off = [0, 0, 0];
    } else {
      const e = [old.x - body.x, old.y - body.y, old.z - body.z];
      if (Math.hypot(...e) > 2) { this.prev = { ...body }; this.off = [0, 0, 0]; }
      else ['x', 'y', 'z'].forEach((k, i) => { this.off[i] += e[i]; this.prev[k] -= e[i]; });
    }
    return fresh;
  }

  step(cmd, food) {
    const s = ++this.seq;
    this.prev = { ...this.body };
    const out = stepBody(this.body, cmd, food);
    this.pending.push({ s, cmd });
    if (this.pending.length > 60) this.pending.shift();
    return { s, ...out };
  }

  shown(alpha, dt) {
    const k = Math.exp(-dt * 12);
    this.off = this.off.map((v) => v * k);
    const { prev: a, body: b, off } = this;
    return {
      x: lerp(a.x, b.x, alpha) + off[0], y: lerp(a.y, b.y, alpha) + off[1], z: lerp(a.z, b.z, alpha) + off[2],
      yaw: a.yaw + angleDiff(a.yaw, b.yaw) * alpha, state: visibleState(b), charge: b.charge,
    };
  }
}

