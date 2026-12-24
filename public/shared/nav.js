// Getting around the roof on foot: straight lines where possible, A* around obstacles.
import { ROOF_X, ROOF_Z, RADIUS } from './config.js';
import { SOLIDS } from './map.js';

const GROUND = SOLIDS.filter((s) => s.y0 < 1 && s.kind !== 'parapet');
const CLEAR = RADIUS + 0.12;
const NX = ROOF_X * 2, NZ = ROOF_Z * 2; // one-unit cells
const cx = (i) => i - ROOF_X + 0.5;
const cz = (j) => j - ROOF_Z + 0.5;

export function isFree(x, z, clear = CLEAR) {
  if (Math.abs(x) > ROOF_X - clear || Math.abs(z) > ROOF_Z - clear) return false;
  for (const s of GROUND) {
    const dx = Math.max(0, Math.abs(x - s.x) - (s.type === 'box' ? s.hw : 0));
    const dz = Math.max(0, Math.abs(z - s.z) - (s.type === 'box' ? s.hd : 0));
    if (Math.hypot(dx, dz) < clear + (s.type === 'cyl' ? s.r : 0)) return false;
  }
  return true;
}

/** True if a pigeon can walk straight from a to b. */
export function walkable(ax, az, bx, bz) {
  const d = Math.hypot(bx - ax, bz - az);
  const n = Math.max(1, Math.ceil(d / 0.3));
  for (let i = 1; i <= n; i++) {
    if (!isFree(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return false;
  }
  return true;
}

const free = new Uint8Array(NX * NZ);
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) free[j * NX + i] = isFree(cx(i), cz(j)) ? 1 : 0;

function nearestCell(x, z) {
  const i0 = Math.min(NX - 1, Math.max(0, Math.floor(x + ROOF_X)));
  const j0 = Math.min(NZ - 1, Math.max(0, Math.floor(z + ROOF_Z)));
  let best = -1, bd = Infinity;
  for (let r = 0; r < 12; r++) {
    for (let j = Math.max(0, j0 - r); j <= Math.min(NZ - 1, j0 + r); j++) {
      for (let i = Math.max(0, i0 - r); i <= Math.min(NX - 1, i0 + r); i++) {
        if (!free[j * NX + i]) continue;
        const d = Math.hypot(cx(i) - x, cz(j) - z);
        if (d < bd) { bd = d; best = j * NX + i; }
      }
    }
    if (best >= 0 && bd <= r) break;
  }
  return best;
}

const STEPS = [[1, 0, 1], [-1, 0, 1], [0, 1, 1], [0, -1, 1], [1, 1, 1.414], [1, -1, 1.414], [-1, 1, 1.414], [-1, -1, 1.414]];
const cost = new Float32Array(NX * NZ);
const from = new Int32Array(NX * NZ);

/** Way points from a to b (b last), or null when there is no way. */
export function findPath(ax, az, bx, bz) {
  if (walkable(ax, az, bx, bz)) return [[bx, bz]];
  const start = nearestCell(ax, az), goal = nearestCell(bx, bz);
  if (start < 0 || goal < 0) return null;
  cost.fill(Infinity);
  from.fill(-1);
  const gi = goal % NX, gj = (goal / NX) | 0;
  const h = (c) => Math.hypot((c % NX) - gi, ((c / NX) | 0) - gj);
  const heap = [[h(start), start]];
  const push = (e) => {
    let k = heap.push(e) - 1;
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (heap[up][0] <= heap[k][0]) break;
      [heap[up], heap[k]] = [heap[k], heap[up]];
      k = up;
    }
  };
  const pop = () => {
    const top = heap[0], last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let k = 0; ;) {
        let m = k;
        for (const c of [2 * k + 1, 2 * k + 2]) if (c < heap.length && heap[c][0] < heap[m][0]) m = c;
        if (m === k) break;
        [heap[m], heap[k]] = [heap[k], heap[m]];
        k = m;
      }
    }
    return top;
  };
  cost[start] = 0;
  while (heap.length) {
    const [f, c] = pop();
    if (c === goal) break;
    if (f > cost[c] + h(c) + 1e-3) continue; // stale entry
    const i = c % NX, j = (c / NX) | 0;
    for (const [di, dj, w] of STEPS) {
      const ni = i + di, nj = j + dj;
      if (ni < 0 || nj < 0 || ni >= NX || nj >= NZ) continue;
      const n = nj * NX + ni;
      if (!free[n] || (di && dj && (!free[j * NX + ni] || !free[nj * NX + i]))) continue;
      const g = cost[c] + w;
      if (g < cost[n] - 1e-6) {
        cost[n] = g;
        from[n] = c;
        push([g + h(n), n]);
      }
    }
  }
  if (cost[goal] === Infinity) return null;
  const cells = [];
  for (let c = goal; c >= 0; c = from[c]) cells.push([cx(c % NX), cz((c / NX) | 0)]);
  cells.reverse();
  if (isFree(bx, bz)) cells.push([bx, bz]);

  // keep only the corners
  const path = [];
  let k = 0;
  if (!isFree(ax, az)) path.push(cells[0]); // coming down from a perch first
  while (k < cells.length - 1) {
    let far = k + 1;
    for (let q = cells.length - 1; q > k + 1; q--) {
      if (walkable(cells[k][0], cells[k][1], cells[q][0], cells[q][1])) { far = q; break; }
    }
    path.push(cells[far]);
    k = far;
  }
  return path.length ? path : [cells[0]];
}

export function randomFreePoint(rng, clear = 0.8) {
  for (let i = 0; i < 200; i++) {
    const x = (rng() * 2 - 1) * (ROOF_X - 1), z = (rng() * 2 - 1) * (ROOF_Z - 1);
    if (isFree(x, z, clear)) return [x, z];
  }
  return [4, 0];
}
