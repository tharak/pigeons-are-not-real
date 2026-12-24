// A computer opponent. It blends in by thinking like an NPC, and it hunts only
// with evidence a person at the screen would have too: who looks like a robot from
// close by, who fired, who the flock runs from, who runs or never stops walking.
import * as C from './config.js';
import { angleDiff, dist2d, yawTo } from './math.js';
import { goTo, makeBrain, thinkNpc } from './npc.js';
import { canSee, chargeFor } from './physics.js';

const SIGHT = 20;
const SHOOT_FROM = 15;
const TELL_ROBOTS = 13; // the distance at which one passes for a pigeon

export const makeHunter = (rng) => ({
  brain: makeBrain(rng), suspicion: new Map(), prey: 0, aim: 0, repath: 0, lie: 0,
});

const sees = (p, o) => canSee(p.x, p.y + 0.75, p.z, o.x, o.y + 0.5, o.z);

function suspect(h, id, amount) {
  h.suspicion.set(id, Math.min(1.6, (h.suspicion.get(id) || 0) + amount));
}

/** Called for every shot on the roof. */
export function hearShot(h, me, shooter) {
  if (shooter === me) return;
  const d = dist2d(me.x, me.z, shooter.x, shooter.z);
  if (sees(me, shooter)) suspect(h, shooter.id, 1.2 - d * 0.015);
  else if (d < 12) suspect(h, shooter.id, 0.35);
}

function watch(h, me, g, dt) {
  for (const o of g.pigeonList) {
    if (o === me || o.fly) continue;
    const d = dist2d(me.x, me.z, o.x, o.z);
    if (d > SIGHT + 6) continue;
    const scary = g.threats.includes(o);
    const spookedNearby = !scary && g.threats.some((t) => dist2d(t.x, t.z, o.x, o.z) < C.SPOOK_RADIUS + 3);
    let gain = 0;
    if (o.owner && d < TELL_ROBOTS) gain += 0.05 + 0.4 * (1 - d / TELL_ROBOTS); // a player's bird is a robot
    if (scary) gain += 0.8; // the empty circle around them says it all
    if (d < SIGHT && !spookedNearby) {
      if (o.speed > C.WALK_SPEED + 0.8) gain += 0.22;
      if (o.movingT > 5) gain += 0.11;
      if (o.stillT > 9) gain += 0.05;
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
export function thinkHunter(h, me, g, dt = C.DT) {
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
  let charging = false;

  if (prey && me.seeds > 0 && h.lie <= 0) {
    if (h.prey !== prey.id) { h.prey = prey.id; h.aim = 0.55 + r() * 0.6; h.repath = 0; }
    const d = dist2d(me.x, me.z, prey.x, prey.z);
    const visible = d < SHOOT_FROM && sees(me, prey);
    if (visible) {
      h.aim -= dt;
      charging = true;
      if (h.aim <= 0 && me.cool <= 0 && !me.act && me.charge >= chargeFor(d + 2.5)) {
        h.aim = 0.9 + r() * 0.8;
        h.lie = r() < 0.4 ? 2 + r() * 2 : 0; // sometimes melt back into the crowd
        const err = 0.03 + (prey.speed > 0.5 ? 0.035 : 0);
        // where the prey will be if it keeps going, more or less
        const run = prey.speed * (d / C.BOLT_SPEED) * (0.7 + r() * 0.5);
        const x = prey.x + Math.sin(prey.yaw) * run, z = prey.z + Math.cos(prey.yaw) * run;
        const a = yawTo(me.x, me.z, x, z) + (r() + r() - 1) * err * 1.6, far = dist2d(me.x, me.z, x, z);
        const y = prey.y + 0.45 + (r() + r() - 1) * err * d;
        return { cmd: idleCmd(), shoot: [me.x + Math.sin(a) * far, y, me.z + Math.cos(a) * far] };
      }
      if (d < 8) return { cmd: { ...turnToward(me, prey), h: true }, shoot: null };
    }
    h.repath -= dt;
    if (h.repath <= 0 || !h.brain.path) {
      h.repath = 1;
      goTo(me, h.brain, prey.x, prey.z, null, top > 1.1 && d > 12);
    }
  } else {
    h.prey = 0;
    if (me.seeds < 2 && h.brain.mode === 'idle' && g.food.length) {
      const f = [...g.food].sort((a, b) => dist2d(me.x, me.z, a.x, a.z) - dist2d(me.x, me.z, b.x, b.z))[0];
      goTo(me, h.brain, f.x + r() - 0.5, f.z + r() - 0.5, 'eat');
    }
  }
  return { cmd: { ...thinkNpc(me, g, dt), h: charging }, shoot: null };
}

const idleCmd = () => ({ m: null, r: false, j: false, a: 0 });

function turnToward(me, prey) {
  const cmd = idleCmd();
  const a = yawTo(me.x, me.z, prey.x, prey.z);
  if (Math.abs(angleDiff(me.yaw, a)) > 0.35) cmd.m = a;
  return cmd;
}
