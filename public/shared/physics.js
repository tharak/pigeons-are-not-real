// Movement, ray casts and the aiming camera. Pure functions on plain objects:
// the browser predicts the local player with exactly the code the server runs.
//
// Angles: yaw 0 faces +z and forward is (sin yaw, cos yaw). Positive pitch looks up.
import * as C from './config.js';
import { SOLIDS } from './map.js';
import { angleDiff, clamp } from './math.js';

/** The part of a pigeon that a command can change, and that prediction replays. */
export function newBody(x = 0, z = 0, yaw = 0) {
  return {
    x, y: 0, z, yaw, vy: 0, speed: 0, grounded: true, airHop: true, // whether it can still hop in the air
    act: C.ACT_NONE, actT: 0, plantT: 0, cool: 0, seeds: 0, charge: 0,
  };
}
export const BODY_KEYS = Object.keys(newBody());
export const copyBody = (from, to = {}) => {
  for (const k of BODY_KEYS) to[k] = from[k];
  return to;
};

/** Height of whatever is under (x, z) for something at height y. */
export function groundAt(x, z, y) {
  let g = 0;
  for (const s of SOLIDS) {
    if (s.y1 <= g || s.y1 > y + 0.12) continue;
    const inside = s.type === 'box'
      ? Math.abs(x - s.x) < s.hw + 0.12 && Math.abs(z - s.z) < s.hd + 0.12
      : Math.hypot(x - s.x, z - s.z) < s.r + 0.12;
    if (inside) g = s.y1;
  }
  return g;
}

function pushOut(p) {
  const R = C.RADIUS;
  for (const s of SOLIDS) {
    if (p.y > s.y1 - 0.08 || p.y + C.HEIGHT < s.y0) continue;
    if (s.type === 'cyl') {
      const dx = p.x - s.x, dz = p.z - s.z;
      const d = Math.hypot(dx, dz), min = s.r + R;
      if (d < min) {
        const k = d > 1e-6 ? min / d : 0;
        p.x = d > 1e-6 ? s.x + dx * k : s.x + min;
        p.z = d > 1e-6 ? s.z + dz * k : s.z;
      }
      continue;
    }
    const cx = clamp(p.x, s.x - s.hw, s.x + s.hw);
    const cz = clamp(p.z, s.z - s.hd, s.z + s.hd);
    const dx = p.x - cx, dz = p.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= R * R) continue;
    if (d2 > 1e-9) {
      const k = R / Math.sqrt(d2);
      p.x = cx + dx * k;
      p.z = cz + dz * k;
    } else {
      // centre is inside the box: leave by the nearest side
      const l = p.x - (s.x - s.hw), r = s.x + s.hw - p.x;
      const n = p.z - (s.z - s.hd), f = s.z + s.hd - p.z;
      const m = Math.min(l, r, n, f);
      if (m === l) p.x = s.x - s.hw - R;
      else if (m === r) p.x = s.x + s.hw + R;
      else if (m === n) p.z = s.z - s.hd - R;
      else p.z = s.z + s.hd + R;
    }
  }
  p.x = clamp(p.x, -C.ROOF_X + R, C.ROOF_X - R);
  p.z = clamp(p.z, -C.ROOF_Z + R, C.ROOF_Z - R);
}

export const foodNear = (x, z, food) =>
  food.find((f) => f.n > 0 && Math.hypot(f.x - x, f.z - z) < C.FOOD_REACH) || null;

/**
 * Advance one pigeon by one tick.
 * cmd: { m: heading or null, r: run, j: jump, a: action, h: hold to charge, f: fire, y: aim yaw, p: aim pitch }
 * Returns what happened: { fired, range: of that shot, done: finished action, hopped }.
 */
export function stepBody(p, cmd, food, dt = C.DT) {
  const out = { fired: false, range: 0, done: 0, hopped: false };
  p.cool = Math.max(0, p.cool - dt);
  p.plantT = Math.max(0, p.plantT - dt);

  if (cmd.f && p.cool <= 0 && p.seeds > 0) {
    p.seeds--;
    p.cool = C.SHOT_COOLDOWN;
    p.plantT = C.SHOT_PLANT;
    p.yaw = cmd.y;
    p.act = C.ACT_NONE;
    p.actT = 0;
    p.speed = 0;
    out.fired = true;
    out.range = rangeOf(p.charge);
    p.charge = 0;
  } else if (cmd.h && p.cool <= 0 && p.seeds > 0) p.charge = Math.min(1, p.charge + dt / C.CHARGE_TIME);
  else p.charge = 0;

  if (p.act) {
    p.actT -= dt;
    if (p.actT <= 0) {
      out.done = p.act;
      p.act = C.ACT_NONE;
      p.actT = 0;
    }
  } else if (cmd.a && p.grounded && p.plantT <= 0) {
    // eating needs food in reach; anywhere else it is just a peck at the ground
    p.act = cmd.a === C.ACT_EAT && foodNear(p.x, p.z, food) ? C.ACT_EAT : C.ACT_PECK;
    p.actT = p.act === C.ACT_EAT ? C.EAT_TIME : C.PECK_TIME;
  }

  const free = !p.act && p.plantT <= 0;
  let want = 0;
  const walk = cmd.m !== null && cmd.m !== undefined;
  // someone who stands and charges turns to where they aim
  if (free && (walk || (p.charge > 0 && Number.isFinite(cmd.y)))) {
    const d = angleDiff(p.yaw, walk ? cmd.m : cmd.y);
    const turn = C.TURN_RATE * dt;
    p.yaw += clamp(d, -turn, turn);
    if (walk) want = (cmd.r ? C.RUN_SPEED : C.WALK_SPEED) * Math.max(0.2, Math.cos(d));
  }
  const dv = C.ACCEL * dt;
  p.speed += clamp(want - p.speed, -dv, dv);

  if (cmd.j && free && (p.grounded || p.airHop)) {
    p.vy = p.grounded ? C.JUMP_SPEED : C.AIR_JUMP_SPEED;
    p.airHop = p.grounded;
    p.grounded = false;
    out.hopped = true;
  }

  p.x += Math.sin(p.yaw) * p.speed * dt;
  p.z += Math.cos(p.yaw) * p.speed * dt;
  pushOut(p);

  const g = groundAt(p.x, p.z, p.y);
  if (p.grounded && p.y > g + 0.02) p.grounded = false; // walked off an edge
  if (!p.grounded) {
    p.vy -= C.GRAVITY * dt;
    p.y += p.vy * dt;
    if (p.y <= g && p.vy <= 0) {
      p.y = g;
      p.vy = 0;
      p.grounded = p.airHop = true;
    }
  }
  return out;
}

/** A player's bird passes for any other, until its laser charges or its disguise has just dropped. */
export const isBare = (p) => !!p.owner && (p.charge > 0 || p.bare > 0);
export const visibleLook = (p) => (isBare(p) ? p.look + C.LOOKS : p.look);

/** What the other players get to see of a pigeon. */
export function visibleState(p) {
  if (p.fly) return C.S_FLY;
  if (!p.grounded) return C.S_AIR;
  if (p.act === C.ACT_PECK) return C.S_PECK;
  if (p.act === C.ACT_EAT) return C.S_EAT;
  if (p.speed > (C.WALK_SPEED + C.RUN_SPEED) / 2) return C.S_RUN;
  if (p.speed > 0.2) return C.S_WALK;
  return C.S_IDLE;
}

// --- rays ---------------------------------------------------------------

function raySlab(o, d, lo, hi, range) {
  if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
  let a = (lo - o) / d, b = (hi - o) / d;
  if (a > b) [a, b] = [b, a];
  if (a > range[0]) range[0] = a;
  if (b < range[1]) range[1] = b;
  return range[0] <= range[1];
}

/** Distance along a unit ray to the first solid or the floor, at most max. */
export function rayWorld(ox, oy, oz, dx, dy, dz, max, grow = 0) {
  let best = max;
  const overRoof = (t) => Math.abs(ox + dx * t) < C.ROOF_X + 1 && Math.abs(oz + dz * t) < C.ROOF_Z + 1;
  if (dy < 0) {
    const t = (grow - oy) / dy;
    if (t >= 0 && t < best && overRoof(t)) best = t;
  }
  const r = [0, 0];
  for (const s of SOLIDS) {
    r[0] = 0;
    r[1] = best;
    if (!raySlab(oy, dy, s.y0 - grow, s.y1 + grow, r)) continue;
    if (s.type === 'box') {
      if (!raySlab(ox, dx, s.x - s.hw - grow, s.x + s.hw + grow, r)) continue;
      if (!raySlab(oz, dz, s.z - s.hd - grow, s.z + s.hd + grow, r)) continue;
    } else {
      const fx = ox - s.x, fz = oz - s.z, R = s.r + grow;
      const a = dx * dx + dz * dz, b = fx * dx + fz * dz, c = fx * fx + fz * fz - R * R;
      if (a < 1e-9) {
        if (c > 0) continue;
      } else {
        const q = b * b - a * c;
        if (q < 0) continue;
        const h = Math.sqrt(q);
        r[0] = Math.max(r[0], (-b - h) / a);
        r[1] = Math.min(r[1], (-b + h) / a);
        if (r[0] > r[1]) continue;
      }
    }
    if (r[0] < best) best = r[0];
  }
  return best;
}

// A pigeon is two balls to a bullet: body and head.
const HIT_BALLS = [[0.42, 0.4], [0.78, 0.22]];

/** Distance along a unit ray to a pigeon standing at (px, py, pz), or Infinity. */
export function rayPigeon(ox, oy, oz, dx, dy, dz, px, py, pz) {
  let best = Infinity;
  for (const [h, r] of HIT_BALLS) {
    const fx = ox - px, fy = oy - (py + h), fz = oz - pz;
    const b = fx * dx + fy * dy + fz * dz;
    const c = fx * fx + fy * fy + fz * fz - r * r;
    const q = b * b - c;
    if (q < 0) continue;
    const t = -b - Math.sqrt(q);
    if (t >= 0 && t < best) best = t;
  }
  return best;
}

/** How far a bolt can fly along a unit ray, up to len, before it touches a pigeon at (px, py, pz); Infinity for a miss. */
export function touchPigeon([ox, oy, oz], [dx, dy, dz], len, [px, py, pz], thick = C.BOLT_RADIUS) {
  let best = Infinity;
  for (const [h, r] of HIT_BALLS) {
    const fx = px - ox, fy = py + h - oy, fz = pz - oz;
    const t = clamp(fx * dx + fy * dy + fz * dz, 0, len);
    if (t < best && Math.hypot(fx - dx * t, fy - dy * t, fz - dz * t) < r + thick) best = t;
  }
  return best;
}

export function canSee(ax, ay, az, bx, by, bz) {
  const dx = bx - ax, dy = by - ay, dz = bz - az;
  const d = Math.hypot(dx, dy, dz);
  return d < 1e-6 || rayWorld(ax, ay, az, dx / d, dy / d, dz / d, d) >= d - 1e-6;
}

// --- camera and aim -----------------------------------------------------

export const PITCH_MIN = -1.15;
export const PITCH_MAX = 0.6;
const CAM_BACK = 4.3;
const CAM_SIDE = 0.6;
const CAM_UP = 1.4;

export const aimDir = (yaw, pitch) => [
  Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch),
];

/**
 * Over-the-shoulder camera. The server calls this too, so the crosshair on
 * screen and the shot the server resolves come from the same place.
 */
export function cameraFor(x, y, z, yaw, pitch) {
  const rx = -Math.cos(yaw), rz = Math.sin(yaw);
  const top = y + CAM_UP;
  const side = Math.max(0, rayWorld(x, top, z, rx, 0, rz, CAM_SIDE + 0.25) - 0.25);
  const px = x + rx * side, pz = z + rz * side;
  const [dx, dy, dz] = aimDir(yaw, pitch);
  const back = Math.max(0.3, rayWorld(px, top, pz, -dx, -dy, -dz, CAM_BACK, 0.2));
  return { x: px - dx * back, y: top - dy * back, z: pz - dz * back, dx, dy, dz, back };
}

/** What the crosshair is on. `birds` are the positions of everyone else; `bird` is an index into it, or -1. */
export function underCrosshair(cam, birds) {
  let t = rayWorld(cam.x, cam.y, cam.z, cam.dx, cam.dy, cam.dz, C.AIM_RANGE), bird = -1;
  birds.forEach((b, i) => {
    const d = rayPigeon(cam.x, cam.y, cam.z, cam.dx, cam.dy, cam.dz, ...b);
    if (d > cam.back && d < t) { t = d; bird = i; } // birds between camera and shooter do not count
  });
  t = Math.max(t, cam.back + 1);
  return { at: [cam.x + cam.dx * t, cam.y + cam.dy * t, cam.z + cam.dz * t], bird };
}

/** Where the laser comes out: the open beak. */
export const mouthOf = (x, y, z, yaw) => [x + Math.sin(yaw) * 0.45, y + 0.8, z + Math.cos(yaw) * 0.45];

/** The unit vector from one point to another. */
export function towards(a, b) {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(...d) || 1;
  return d.map((v) => v / len);
}

export const rangeOf = (charge) => C.RANGE_MIN + (C.RANGE_MAX - C.RANGE_MIN) * charge;
export const chargeFor = (range) => clamp((range - C.RANGE_MIN) / (C.RANGE_MAX - C.RANGE_MIN), 0, 1);
