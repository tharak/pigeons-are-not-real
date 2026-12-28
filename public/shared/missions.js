// What a robot pigeon is really here for. Each player has one secret mission at a time, at one of a few places
// that everybody can see. All of them take something that ordinary pigeons hardly ever do, and there is not
// much time: whoever has a mission has to act suspiciously, and whoever keeps an eye on those places sees it.
import * as C from './config.js';
import { CROSSES, FUSES, SOLIDS } from './map.js';
import { angleDiff, dist2d, yawTo } from './math.js';

const PLACES = {
  hop: CROSSES, // hop on a red X
  lap: SOLIDS.filter((s) => s.kind === 'dish'), // walk in circles around it
  stare: FUSES, // stand still in front of one
  dash: SOLIDS.filter((s) => s.kind === 'toolbox'), // run from one to another
};
const NEED = { hop: C.HOPS, lap: C.LAPS, stare: C.STARE_TIME, dash: 2 };
const TURN = Math.PI * 2;

/** From a point to the outside of a box. */
const gapTo = (p, s) => Math.hypot(Math.max(0, Math.abs(p.x - s.x) - s.hw), Math.max(0, Math.abs(p.z - s.z) - s.hd));
const near = (p, s, reach) => dist2d(p.x, p.z, s.x, s.z) < reach;

/** A new mission for the bird p, other than the last kind and not where it already stands. */
export function newMission(p, g, last = '') {
  const pick = (l) => l[Math.floor(g.rng() * l.length)];
  const kind = pick(Object.keys(PLACES).filter((k) => k !== last)), all = PLACES[kind];
  const place = pick(all.filter((s) => !near(p, s, 7)));
  const m = { kind, place, have: 0, need: NEED[kind], t: C.MISSION_TIME };
  if (kind === 'dash') { m.from = place; m.to = pick(all.filter((s) => s !== place)); }
  return m;
}

/** Whether p stands where the mission can be carried out. */
export function inPlace(m, p) {
  if (m.kind === 'hop') return near(p, m.place, C.X_REACH);
  if (m.kind === 'lap') return near(p, m.place, C.LAP_REACH);
  if (m.kind === 'stare') return p.grounded && near(p, m.place, C.FUSE_REACH);
  return gapTo(p, m.place) < C.TOOL_REACH;
}

export const dashTime = (a, b) => C.DASH_TURN + (dist2d(a.x, a.z, b.x, b.z) / C.RUN_SPEED) * C.DASH_SLACK;

/** One tick of it. hopped: the bird has just left the ground, or hopped again in the air. Returns 'done', 'late' or null. */
export function carryOut(m, p, hopped) {
  const here = inPlace(m, p);
  if (m.kind === 'hop') m.have += here && hopped ? 1 : 0;
  else if (m.kind === 'stare') m.have = here && !p.act && p.speed < 0.2 ? m.have + C.DT : 0;
  else if (m.kind === 'lap') m.have = here ? Math.abs(p.round) / TURN : 0;
  else if (!m.have) {
    if (here) Object.assign(m, { have: 1, place: m.to, run: dashTime(m.from, m.to) });
  } else if (here) m.have = 2;
  else if ((m.run -= C.DT) <= 0) Object.assign(m, { have: 0, place: m.from }); // too slow: fetch another
  if (m.have >= m.need - 1e-6) return 'done';
  return (m.t -= C.DT) <= 0 ? 'late' : null;
}

/** Each tick, for each bird: how far it has gone round the dish beside it, in radians. Turning back undoes it. */
export function circle(p) {
  const s = PLACES.lap.find((q) => near(p, q, C.LAP_REACH));
  if (!s) { p.round = 0; p.roundAt = null; return; }
  const at = yawTo(s.x, s.z, p.x, p.z);
  if (p.roundAt !== null) p.round += angleDiff(p.roundAt, at);
  p.roundAt = at;
}

/** Whether what this bird is doing looks like a mission, to someone who knows where those take place. */
export const looksBusy = (p) => p.hops > 2.5
  || (p.stillT > 3 && FUSES.some((s) => near(p, s, C.FUSE_REACH)))
  || Math.abs(p.round) > TURN * 0.7;
