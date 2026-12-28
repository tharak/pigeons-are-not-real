// What a robot pigeon is really here for. Each player has one secret mission at a time. It is done with the same
// things any pigeon does, so carrying it out gives nobody away. Finishing it does: for a moment the disguise drops.
import * as C from './config.js';
import { PERCHES, SOLIDS } from './map.js';
import { dist2d } from './math.js';

const BUGS = SOLIDS.filter((s) => ['vent', 'ac', 'chimney'].includes(s.kind));
const PLACES = PERCHES.filter((s) => ['skylight', 'duct', 'pallet', 'planter'].includes(s.kind));
export const PLACE_NAMES = { vent: 'vent', ac: 'air conditioner', chimney: 'chimney', skylight: 'skylight', duct: 'duct', pallet: 'pallet', planter: 'planter' };

/** From a point to the outside of a solid. */
const gapTo = (p, s) => (s.type === 'cyl' ? Math.max(0, dist2d(p.x, p.z, s.x, s.z) - s.r)
  : Math.hypot(Math.max(0, Math.abs(p.x - s.x) - s.hw), Math.max(0, Math.abs(p.z - s.z) - s.hd)));
const onTop = (p, s) => p.grounded && Math.abs(p.y - s.y1) < 0.1 && Math.abs(p.x - s.x) < s.hw + 0.1 && Math.abs(p.z - s.z) < s.hd + 0.1;

/** A new mission for the bird p, other than the last kind and not where it already stands. */
export function newMission(p, g, last = '') {
  const r = g.rng, kinds = ['bug', 'watch', 'tail'].filter((k) => k !== last), kind = kinds[Math.floor(r() * kinds.length)];
  const pick = (l) => l[Math.floor(r() * l.length)];
  if (kind === 'tail') {
    const birds = g.pigeonList.filter((o) => !o.owner && !o.fly && o !== p);
    if (birds.length) { const o = pick(birds); return { kind, bird: o.id, x: o.x, z: o.z, have: 0, need: C.TAIL_TIME }; }
  }
  const from = kind === 'watch' ? PLACES : BUGS, far = from.filter((s) => dist2d(p.x, p.z, s.x, s.z) > 7), s = pick(far.length ? far : from);
  return { kind: kind === 'watch' ? 'watch' : 'bug', place: s, x: s.x, z: s.z, have: 0, need: kind === 'watch' ? C.WATCH_TIME : C.BUG_PECKS };
}

/** Whether p stands where the mission can be carried out. */
export function inPlace(m, p, g) {
  if (m.kind === 'bug') return p.grounded && gapTo(p, m.place) < C.BUG_REACH;
  if (m.kind === 'watch') return onTop(p, m.place);
  const o = g.pigeons.get(m.bird);
  return !!o && dist2d(p.x, p.z, o.x, o.z) < C.TAIL_REACH;
}

/** One tick of it. pecked: the bird has just finished a peck. Returns 'done', 'gone' when it can no longer be done, or null. */
export function carryOut(m, p, g, pecked) {
  if (m.kind === 'tail') {
    const o = g.pigeons.get(m.bird);
    if (!o || o.owner) return 'gone';
    m.x = o.x; m.z = o.z;
  }
  if (inPlace(m, p, g)) {
    if (m.kind === 'bug') m.have += pecked ? 1 : 0;
    else if (m.kind === 'tail' || p.speed < 0.2) m.have += C.DT;
  }
  return m.have >= m.need - 1e-6 ? 'done' : null;
}
