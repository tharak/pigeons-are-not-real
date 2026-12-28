// The flock. An NPC produces the same commands a player's keyboard does, at the
// same speeds, so nothing about how a bird moves gives a player away except
// what the player chooses to do. It never aims or fires.
import * as C from './config.js';
import { PERCHES } from './map.js';
import { angleDiff, dist2d, yawTo } from './math.js';
import { findPath, isFree, randomFreePoint, walkable } from './nav.js';

export const makeBrain = (rng) => ({
  mode: 'idle', t: rng() * 3, gap: 0, left: 0, next: null,
  path: null, run: false, pause: 0, perch: null,
  alarm: 0, calm: 0, yaw: 0, think: 0,
  lastX: 0, lastZ: 0, stuck: 0,
});

/** The closest thing the flock is afraid of, ignoring the bird itself. */
export function nearestThreat(p, g) {
  let best = null;
  for (const t of g.threats) {
    if (t.bird === p) continue;
    const d = dist2d(p.x, p.z, t.x, t.z);
    if (!best || d - t.reach < best.d - best.reach) best = { d, x: t.x, z: t.z, reach: t.reach };
  }
  return best;
}

function idle(b, t) {
  b.mode = 'idle';
  b.t = t;
  b.path = null;
  b.perch = null;
}

/** Walk to (x, z), then go on with `next`. */
export function goTo(p, b, x, z, next = null, run = false) {
  b.path = findPath(p.x, p.z, x, z);
  if (!b.path) return idle(b, 0.5);
  b.mode = 'walk';
  b.next = next;
  b.run = run;
  b.pause = 0;
  b.stuck = 0;
}

function choose(p, b, g) {
  const r = g.rng;
  const roll = r();
  if (roll < 0.24) {
    b.mode = 'peck';
    b.left = 1 + Math.floor(r() * 4);
    b.gap = 0;
  } else if (roll < 0.5 && g.food.length) {
    // closer piles are more tempting
    const f = g.food
      .map((q) => ({ q, w: dist2d(p.x, p.z, q.x, q.z) + r() * 14 }))
      .sort((a, c) => a.w - c.w)[0].q;
    const a = r() * Math.PI * 2, d = 0.5 + r() * 0.7;
    const x = f.x + Math.sin(a) * d, z = f.z + Math.cos(a) * d;
    if (isFree(x, z)) goTo(p, b, x, z, 'eat', r() < 0.12);
  } else if (roll < 0.56) {
    b.mode = 'hop';
    b.left = r() < 0.25 ? 2 : 1; // sometimes a double
    b.t = 0.7 * b.left;
  } else if (roll < 0.63) {
    const s = PERCHES[Math.floor(r() * PERCHES.length)];
    if (dist2d(p.x, p.z, s.x, s.z) < 20) {
      // stand next to the long side, then hop up
      const wide = s.hw > s.hd;
      const along = (r() * 2 - 1) * ((wide ? s.hw : s.hd) - 0.4);
      const side = r() < 0.5 ? -1 : 1;
      const off = side * ((wide ? s.hd : s.hw) + 0.9);
      const x = s.x + (wide ? along : off), z = s.z + (wide ? off : along);
      if (isFree(x, z)) {
        b.perch = { x: s.x + (wide ? along : 0), z: s.z + (wide ? 0 : along), y: s.y1 };
        goTo(p, b, x, z, 'perch');
      }
    }
  } else if (roll < 0.7) {
    // tag along with another bird
    const o = g.pigeonList[Math.floor(r() * g.pigeonList.length)];
    if (o && o !== p && !o.fly && dist2d(p.x, p.z, o.x, o.z) < 16) {
      const a = r() * Math.PI * 2;
      const x = o.x + Math.sin(a) * 1.3, z = o.z + Math.cos(a) * 1.3;
      if (isFree(x, z)) goTo(p, b, x, z);
    }
  } else if (roll < 0.74) {
    // a sudden scurry, for no reason anyone else can see
    const a = r() * Math.PI * 2, d = 3 + r() * 4;
    const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
    if (isFree(x, z)) goTo(p, b, x, z, null, true);
  } else if (roll < 0.94) {
    const a = r() * Math.PI * 2, d = 2 + r() * 9;
    const x = p.x + Math.sin(a) * d, z = p.z + Math.cos(a) * d;
    if (isFree(x, z, 0.7)) goTo(p, b, x, z, r() < 0.4 ? 'peck' : null);
  } else {
    const [x, z] = randomFreePoint(r);
    goTo(p, b, x, z);
  }
}

function flee(p, b, g, threat, cmd, dt) {
  b.think -= dt;
  if (b.think <= 0) {
    b.think = 0.22 + g.rng() * 0.1;
    let best = -Infinity;
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const sx = Math.sin(a), sz = Math.cos(a);
      const far = walkable(p.x, p.z, p.x + sx * 2.6, p.z + sz * 2.6);
      const near = far || walkable(p.x, p.z, p.x + sx * 0.9, p.z + sz * 0.9);
      const score = dist2d(p.x + sx * 2.6, p.z + sz * 2.6, threat.x, threat.z)
        - (far ? 0 : near ? 2 : 7) + Math.cos(angleDiff(p.yaw, a)) * 0.6 + g.rng() * 0.4;
      if (score > best) { best = score; b.yaw = a; }
    }
  }
  cmd.m = b.yaw;
  cmd.r = true;
  cmd.j = g.rng() < 0.02;
}

function followPath(p, b, g, cmd, dt) {
  if (b.pause > 0) { b.pause -= dt; return false; }
  if (!b.run && g.rng() < dt * 0.14) { b.pause = 0.3 + g.rng() * 1.2; return false; }
  const [x, z] = b.path[0];
  const d = dist2d(p.x, p.z, x, z);
  if (d < (b.path.length > 1 ? 0.45 : 0.3)) {
    b.path.shift();
    return b.path.length === 0;
  }
  b.stuck += dt;
  if (b.stuck > 0.8) {
    if (dist2d(p.x, p.z, b.lastX, b.lastZ) < 0.3) { idle(b, 0.3); return false; }
    b.stuck = 0;
    b.lastX = p.x;
    b.lastZ = p.z;
  }
  cmd.m = yawTo(p.x, p.z, x, z);
  cmd.r = b.run;
  return false;
}

/** Decide what this bird does in the coming tick. */
export function thinkNpc(p, g, dt = C.DT) {
  const b = p.brain, r = g.rng;
  const cmd = { m: null, r: false, j: false, a: 0 };

  const threat = nearestThreat(p, g);
  if (threat && threat.d < threat.reach + (b.mode === 'flee' ? 2 : 0)) {
    b.alarm += dt;
    b.calm = 0.3;
    // the scare travels outward through the flock
    if (b.mode !== 'flee' && b.alarm > threat.d * 0.03) { b.mode = 'flee'; b.think = 0; }
  } else {
    b.alarm = 0;
    if (b.mode === 'flee' && (b.calm -= dt) <= 0) idle(b, 0.4 + r() * 1.5);
  }

  switch (b.mode) {
    case 'flee':
      if (threat) flee(p, b, g, threat, cmd, dt);
      break;
    case 'walk':
      if (followPath(p, b, g, cmd, dt)) {
        if (b.next === 'eat') { b.mode = 'eat'; b.left = 1 + Math.floor(r() * 3); b.gap = 0.1; }
        else if (b.next === 'peck') { b.mode = 'peck'; b.left = 1 + Math.floor(r() * 3); b.gap = 0.1; }
        else if (b.next === 'perch' && b.perch) { b.mode = 'perch'; b.t = 1.6; }
        else idle(b, 0.4 + r() * 2);
      }
      break;
    case 'peck':
    case 'eat':
      if (p.act) break;
      if ((b.gap -= dt) > 0) break;
      if (b.left-- <= 0) { idle(b, 0.3 + r() * 1.8); break; }
      cmd.a = b.mode === 'eat' ? C.ACT_EAT : C.ACT_PECK;
      b.gap = 0.1 + r() * 0.6;
      break;
    case 'hop':
      if (b.left > 0 && p.vy < 1 && (p.grounded || p.airHop)) { cmd.j = true; b.left--; } // the second one near the top of the first
      if (r() < 0.3) cmd.m = p.yaw;
      if ((b.t -= dt) <= 0) idle(b, 0.3 + r() * 1.5);
      break;
    case 'perch': {
      const q = b.perch;
      b.t -= dt;
      const d = dist2d(p.x, p.z, q.x, q.z);
      if ((p.y > q.y - 0.05 && p.grounded && d < 0.5) || b.t <= 0) { idle(b, 1 + r() * 4); break; }
      cmd.m = yawTo(p.x, p.z, q.x, q.z);
      cmd.j = p.grounded && p.y < q.y - 0.05 && Math.abs(angleDiff(p.yaw, cmd.m)) < 0.4;
      break;
    }
    default:
      if ((b.t -= dt) <= 0) { idle(b, 0.2 + r()); choose(p, b, g); }
  }

  keepApart(p, g, cmd);
  return cmd;
}

/** Bend the heading so birds do not walk through each other. */
function keepApart(p, g, cmd) {
  let ax = 0, az = 0, close = 9;
  for (const o of g.pigeonList) {
    if (o === p || o.fly) continue;
    const dx = p.x - o.x, dz = p.z - o.z;
    if (Math.abs(dx) > 0.95 || Math.abs(dz) > 0.95) continue;
    const d = Math.hypot(dx, dz) || 0.01;
    if (d > 0.95) continue;
    close = Math.min(close, d);
    ax += (dx / d) * (0.95 - d) * 1.6;
    az += (dz / d) * (0.95 - d) * 1.6;
  }
  if (close > 0.95) return;
  if (cmd.m !== null) {
    cmd.m = Math.atan2(Math.sin(cmd.m) + ax, Math.cos(cmd.m) + az);
  } else if (close < 0.42 && !p.act && p.grounded && !cmd.a) {
    cmd.m = Math.atan2(ax, az); // shuffle out of someone's feathers
  }
}
