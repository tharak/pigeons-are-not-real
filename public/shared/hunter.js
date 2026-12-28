// A computer opponent. It blends in by thinking like an NPC, and it hunts only
// with evidence a person at the screen would have too: who has a musket out, who the flock runs
// from, who runs or never stops walking, and who is up to something at the places
// where missions happen. In between it carries out its own, which is when others can catch it.
import * as C from './config.js';
import { dist2d, yawTo } from './math.js';
import { inPlace, looksBusy } from './missions.js';
import { isFree } from './nav.js';
import { goTo, makeBrain, thinkNpc } from './npc.js';
import { canSee } from './physics.js';

const SIGHT = 20;
const SHOOT_FROM = 15;

export const makeHunter = (rng) => ({
  brain: makeBrain(rng), suspicion: new Map(), prey: 0, aim: 0, repath: 0, lie: 0, errand: null,
});

const sees = (p, o) => canSee(p.x, p.y + 0.75, p.z, o.x, o.y + 0.5, o.z);

function suspect(h, id, amount) {
  h.suspicion.set(id, Math.min(1.6, (h.suspicion.get(id) || 0) + amount));
}

/** Called for every shot on the roof. */
export function hearShot(h, me, shooter) {
  if (shooter === me) return;
  const d = dist2d(me.x, me.z, shooter.x, shooter.z);
  if (sees(me, shooter)) suspect(h, shooter.id, 0.75 - d * 0.02);
  else if (d < 12) suspect(h, shooter.id, 0.25);
}

function watch(h, me, g, dt) {
  for (const o of g.pigeonList) {
    if (o === me || o.fly) continue;
    const d = dist2d(me.x, me.z, o.x, o.z);
    if (d > SIGHT + 6) continue;
    const scary = g.threats.some((t) => t.bird === o);
    const spookedNearby = !scary && g.threats.some((t) => dist2d(t.x, t.z, o.x, o.z) < t.reach + 3);
    let gain = 0;
    if (scary) gain += 0.8; // the empty circle around them says it all
    if (o.aim) gain += 1; // no pigeon does that
    if (d < SIGHT && !spookedNearby) {
      if (o.speed > C.WALK_SPEED + 0.8) gain += 0.16;
      if (o.movingT > 6) gain += 0.07;
      if (o.stillT > 9) gain += 0.05;
      if (looksBusy(o)) gain += 0.45;
    }
    if (gain && sees(me, o)) suspect(h, o.id, gain * dt);
  }
  for (const [id, v] of h.suspicion) {
    const n = v - 0.055 * dt;
    if (n <= 0 || !g.pigeons.has(id)) h.suspicion.delete(id);
    else h.suspicion.set(id, n);
  }
}

/** Returns { cmd, shoot: point or null }. */
export function thinkHunter(h, me, g, mission = null, dt = C.DT) {
  watch(h, me, g, dt);
  me.brain = h.brain;
  const r = g.rng;

  let prey = null, top = 0.75;
  for (const [id, v] of h.suspicion) {
    const o = g.pigeons.get(id);
    const score = v + (id === h.prey ? 0.15 : 0);
    if (o && score > top) { top = score; prey = o; }
  }
  h.lie = Math.max(0, h.lie - dt);

  if (prey && me.seeds > 0 && h.lie <= 0) {
    if (h.prey !== prey.id) { h.prey = prey.id; h.aim = 0.9 + r() * 0.8; h.repath = 0; }
    const d = dist2d(me.x, me.z, prey.x, prey.z);
    const visible = d < SHOOT_FROM && sees(me, prey);
    if (visible && me.grounded) {
      // musket up, for everyone to see, until it is steady
      if (me.aim) h.aim -= dt;
      if (h.aim <= 0 && me.cool <= 0) {
        h.prey = 0;
        h.lie = C.RELOAD_TIME - 0.5 + (r() < 0.4 ? 2 + r() * 2 : 0); // a pigeon again while it reloads, sometimes for longer
        const err = 0.03 + (prey.speed > 0.5 ? 0.035 : 0);
        // where the prey will be if it keeps going, more or less
        const run = prey.speed * (d / C.BALL_SPEED) * (0.7 + r() * 0.5);
        const x = prey.x + Math.sin(prey.yaw) * run, z = prey.z + Math.cos(prey.yaw) * run;
        const a = yawTo(me.x, me.z, x, z) + (r() + r() - 1) * err * 1.6, far = dist2d(me.x, me.z, x, z);
        const y = prey.y + 0.45 + (r() + r() - 1) * err * d;
        return { cmd: idleCmd(), shoot: [me.x + Math.sin(a) * far, y, me.z + Math.cos(a) * far] };
      }
      return { cmd: { ...idleCmd(), h: true, y: yawTo(me.x, me.z, prey.x, prey.z) }, shoot: null };
    }
    h.repath -= dt;
    if (h.repath <= 0 || !h.brain.path) {
      h.repath = 1;
      goTo(me, h.brain, prey.x, prey.z, null, top > 1.1 && d > 12);
    }
  } else {
    h.prey = 0;
    if (mission) h.work = pursue(mission, h, me, g, dt);
    if (h.work && mission) { /* on it */ } else if (me.seeds < 2 && h.brain.mode === 'idle' && g.food.length) {
      const f = [...g.food].sort((a, b) => dist2d(me.x, me.z, a.x, a.z) - dist2d(me.x, me.z, b.x, b.z))[0];
      goTo(me, h.brain, f.x + r() - 0.5, f.z + r() - 0.5, 'eat');
    }
  }
  return { cmd: thinkNpc(me, g, dt), shoot: null };
}

/** Goes about a mission, with some of the breaks that a pigeon takes. Returns whether it is busy with it. */
function pursue(m, h, me, g, dt) {
  const b = h.brain, r = g.rng, there = inPlace(m, me), { x, z } = m.place;
  if (m.kind === 'dash' && m.have) { // no breaks here
    if (!there && !(b.mode === 'walk' && b.run)) beside(m.place, me, b, r, true);
    return true;
  }
  if (b.mode === 'flee') return false;
  if (m.kind === 'stare' && there) { b.mode = 'idle'; b.t = 0.5; return true; }
  if (b.mode === 'walk' && h.errand === m) return true;
  if (b.mode !== 'idle' || r() > dt * 1.5) return b.mode === 'hop' && there;
  h.errand = m;
  if (m.kind === 'dash') beside(m.place, me, b, r);
  else if (m.kind === 'stare') goTo(me, b, x + Math.sin(m.place.yaw) * 0.75, z + Math.cos(m.place.yaw) * 0.75);
  else if (m.kind === 'hop' && there) { b.mode = 'hop'; b.left = m.need - m.have; b.t = 0.7 * b.left; }
  else if (m.kind === 'hop') goTo(me, b, x + r() * 0.6 - 0.3, z + r() * 0.6 - 0.3);
  else {
    // round and round, from the side it comes from
    const a = yawTo(x, z, me.x, me.z), steps = Math.ceil((m.need - m.have) * 8) + 2, at = (n) => [x + Math.sin(a + n * Math.PI / 4) * 1.5, z + Math.cos(a + n * Math.PI / 4) * 1.5];
    goTo(me, b, ...at(0));
    for (let n = 1; b.path && n <= steps; n++) b.path.push(at(n));
  }
  return true;
}

/** Go and stand next to a toolbox. */
function beside(s, me, b, r, run = false) {
  for (let i = 0; i < 12; i++) {
    const a = r() * Math.PI * 2, x = s.x + Math.sin(a) * (s.hw + 0.7), z = s.z + Math.cos(a) * (s.hd + 0.7);
    if (isFree(x, z)) return goTo(me, b, x, z, null, run);
  }
}

const idleCmd = () => ({ m: null, r: false, j: false, a: 0 });
