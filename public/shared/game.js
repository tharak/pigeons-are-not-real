// The rules. A Game knows nothing about networks or screens: feed it commands,
// call step(), read `events`. Runs in Node on the server and in the browser
// for practice matches.
import * as C from './config.js';
import { hearShot, makeHunter, thinkHunter } from './hunter.js';
import { angleDiff, clamp, dist2d, lerp, makeRng, yawTo } from './math.js';
import { randomFreePoint } from './nav.js';
import { makeBrain, thinkNpc } from './npc.js';
import { cameraFor, foodNear, mouthOf, newBody, rayPigeon, rayWorld, stepBody, underCrosshair } from './physics.js';

export class Game {
  constructor({ seed = Date.now(), npcs = C.NPC_COUNT } = {}) {
    this.rng = makeRng(seed);
    this.npcTarget = npcs;
    this.tick = 0;
    this.nextId = 1;
    this.pigeons = new Map();
    this.players = new Map();
    this.food = [];
    this.foodTimer = 0;
    this.threats = []; // pigeons the flock is fleeing from right now
    this.events = [];
    this.history = [];
    this.cooT = 0;
    this.scoring = true;
    for (let i = 0; i < npcs; i++) {
      const [x, z] = randomFreePoint(this.rng);
      this.addNpc(x, z);
    }
    while (this.food.length < C.FOOD_PILES) this.dropFood();
  }

  get pigeonList() {
    return this._list || (this._list = [...this.pigeons.values()]);
  }

  // --- pigeons and players

  addNpc(x, z) {
    // ids are random so that they say nothing about who arrived when
    let id;
    do id = 1 + Math.floor(this.rng() * 65000); while (this.pigeons.has(id));
    const p = Object.assign(newBody(x, z, (this.rng() * 2 - 1) * Math.PI), {
      id, look: this.pickLook(), owner: null, brain: makeBrain(this.rng), fly: null, movingT: 0, stillT: 0,
    });
    this.pigeons.set(id, p);
    this._list = null;
    return p;
  }

  pickLook() {
    const r = this.rng();
    return r < 0.32 ? 0 : r < 0.56 ? 1 : r < 0.68 ? 2 : r < 0.76 ? 3 : r < 0.86 ? 4 : r < 0.94 ? 5 : 6;
  }

  /** A new bird glides in from over the city. */
  flyIn() {
    const [x, z] = randomFreePoint(this.rng, 1);
    const a = this.rng() * Math.PI * 2, d = 45 + this.rng() * 15;
    const p = this.addNpc(x + Math.sin(a) * d, z + Math.cos(a) * d);
    p.fly = { t: 0, time: 5 + this.rng() * 1.5, x0: p.x, z0: p.z, x1: x, z1: z, h: 16 + this.rng() * 8 };
    p.y = p.fly.h;
    p.yaw = yawTo(p.x, p.z, x, z);
    p.grounded = false;
    return p;
  }

  addPlayer(id, name, { bot = false } = {}) {
    const pl = {
      id, name, bot, pigeon: null, score: 0, kills: 0, deaths: 0, innocents: 0,
      spookT: 0, respawnT: 0, killedBy: '', hunter: bot ? makeHunter(this.rng) : null,
    };
    this.players.set(id, pl);
    this.possess(pl);
    return pl;
  }

  removePlayer(id) {
    const pl = this.players.get(id);
    if (!pl) return;
    this.release(pl);
    this.players.delete(id);
  }

  /** The player leaves the bird, which carries on as an ordinary NPC. */
  release(pl) {
    const p = pl.pigeon;
    pl.pigeon = null;
    pl.spookT = 0;
    if (p) {
      p.owner = null;
      p.seeds = 0;
      p.brain = makeBrain(this.rng);
    }
  }

  /**
   * A player spawns by taking over an NPC that is already on the roof, usually
   * well away from the others. From then on it looks like a robot.
   */
  possess(pl) {
    const others = [...this.players.values()].filter((o) => o !== pl && o.pigeon).map((o) => o.pigeon);
    const hosts = this.pigeonList.filter((p) => !p.owner && !p.fly && p.grounded);
    if (!hosts.length) {
      const [x, z] = randomFreePoint(this.rng);
      hosts.push(this.addNpc(x, z));
    }
    const room = (p) => Math.min(40, ...others.map((o) => dist2d(p.x, p.z, o.x, o.z)),
      ...this.threats.map((t) => dist2d(p.x, p.z, t.x, t.z) - C.SPOOK_RADIUS));
    const ranked = hosts.map((p) => ({ p, d: room(p) })).sort((a, b) => b.d - a.d);
    const pick = ranked[Math.floor(this.rng() * Math.ceil(ranked.length / 3))].p;
    pick.owner = pl.id;
    pick.brain = null;
    pick.seeds = C.START_SEEDS;
    pick.cool = 0.5;
    pl.pigeon = pick;
    pl.spookT = 0;
    pl.respawnT = 0;
    if (pl.bot) pl.hunter = makeHunter(this.rng);
  }

  /** Fresh scores and fresh birds for everyone. */
  newRound() {
    for (const pl of this.players.values()) {
      this.release(pl);
      Object.assign(pl, { score: 0, kills: 0, deaths: 0, innocents: 0, killedBy: '' });
    }
    this.threats = [];
    for (const pl of this.players.values()) this.possess(pl);
  }

  dropFood() {
    for (let i = 0; i < 30; i++) {
      const [x, z] = randomFreePoint(this.rng, 1.3);
      if (this.food.some((f) => dist2d(f.x, f.z, x, z) < 8) && i < 29) continue;
      this.food.push({ id: this.nextId++, x, z, n: 10 + Math.floor(this.rng() * 8) });
      return;
    }
  }

  // --- one tick

  /** Run one command of a player's. Humans may send zero or two in a tick; see Room. */
  command(id, cmd, viewTick = this.tick) {
    const pl = this.players.get(id);
    const p = pl?.pigeon;
    if (!p) return;
    const out = stepBody(p, cmd, this.food);
    if (cmd.c) this.coo();
    if (out.fired) this.shoot(pl, cmd.y, cmd.p, viewTick, out.range);
    if (out.done === C.ACT_EAT) this.eat(p);
  }

  /** One player calls and every bird on the roof answers, so the call gives nobody away. */
  coo() {
    if (this.cooT > 0) return;
    this.cooT = C.COO_PAUSE;
    this.events.push({ e: 'coo' });
  }

  step() {
    this.tick++;
    this.cooT = Math.max(0, this.cooT - C.DT);
    this.threats = [...this.players.values()].filter((q) => q.spookT > 0 && q.pigeon).map((q) => q.pigeon);

    for (const p of this.pigeonList) {
      if (p.fly) this.glide(p);
      else if (!p.owner) {
        const out = stepBody(p, thinkNpc(p, this), this.food);
        if (out.done === C.ACT_EAT) this.eat(p);
      }
    }
    for (const pl of this.players.values()) {
      if (pl.bot && pl.pigeon) this.runBot(pl);
      pl.spookT = Math.max(0, pl.spookT - C.DT);
      if (!pl.pigeon && (pl.respawnT -= C.DT) <= 0) this.possess(pl);
    }
    for (const p of this.pigeonList) {
      if (p.speed > 0.3) { p.movingT += C.DT; p.stillT = 0; }
      else { p.stillT = p.act ? 0 : p.stillT + C.DT; if (p.stillT > 0.25 || p.act) p.movingT = 0; }
    }

    this.food = this.food.filter((f) => f.n > 0);
    if (this.food.length < C.FOOD_PILES && (this.foodTimer += C.DT) > 3) {
      this.foodTimer = 0;
      this.dropFood();
    }
    if (this.tick % 45 === 0) {
      const npcs = this.pigeonList.filter((p) => !p.owner).length;
      if (npcs < this.npcTarget) this.flyIn();
    }

    this.history.push({ tick: this.tick, at: new Map(this.pigeonList.map((p) => [p.id, [p.x, p.y, p.z]])) });
    if (this.history.length > C.MAX_REWIND_TICKS + 2) this.history.shift();
  }

  runBot(pl) {
    const p = pl.pigeon;
    const { cmd, shoot } = thinkHunter(pl.hunter, p, this);
    if (shoot) {
      cmd.f = true;
      cmd.y = yawTo(p.x, p.z, shoot[0], shoot[2]);
    }
    const out = stepBody(p, cmd, this.food);
    if (out.fired) this.resolveShot(pl, shoot, this.tick, out.range);
    if (out.done === C.ACT_EAT) this.eat(p);
  }

  glide(p) {
    const f = p.fly;
    f.t = Math.min(1, f.t + C.DT / f.time);
    const e = 1 - (1 - f.t) ** 1.7;
    p.x = lerp(f.x0, f.x1, e);
    p.z = lerp(f.z0, f.z1, e);
    p.y = f.h * (1 - f.t) ** 1.5;
    p.yaw += clamp(angleDiff(p.yaw, yawTo(f.x0, f.z0, f.x1, f.z1)), -0.1, 0.1);
    if (f.t >= 1) {
      Object.assign(p, { fly: null, y: 0, vy: 0, grounded: true, speed: 0 });
      p.brain.t = 0.5 + this.rng() * 2;
    }
  }

  eat(p) {
    const f = foodNear(p.x, p.z, this.food);
    if (!f) return;
    f.n--;
    if (p.owner && p.seeds < C.MAX_SEEDS) {
      p.seeds++;
      this.events.push({ e: 'seed', to: p.owner });
    }
  }

  // --- shooting

  /** Where everybody was on the shooter's screen, a moment ago. */
  positionsAt(tick) {
    const t = clamp(tick, this.tick - C.MAX_REWIND_TICKS, this.tick);
    const now = (id) => { const p = this.pigeons.get(id); return [p.x, p.y, p.z]; };
    if (t >= this.tick || !this.history.length) return now;
    const i = this.history.findIndex((h) => h.tick >= t);
    if (i < 0) return now;
    const b = this.history[i], a = this.history[Math.max(0, i - 1)];
    const k = b.tick === a.tick ? 1 : clamp((t - a.tick) / (b.tick - a.tick), 0, 1);
    return (id) => {
      const q = b.at.get(id), o = a.at.get(id) || q;
      return q ? [lerp(o[0], q[0], k), lerp(o[1], q[1], k), lerp(o[2], q[2], k)] : now(id);
    };
  }

  /** A human shot: find what the crosshair is on, then shoot at that. */
  shoot(pl, yaw, pitch, viewTick, range) {
    const p = pl.pigeon;
    const cam = cameraFor(p.x, p.y, p.z, yaw, pitch);
    const at = this.positionsAt(viewTick);
    const target = underCrosshair(cam, this.pigeonList.filter((o) => o !== p).map((o) => at(o.id)));
    this.resolveShot(pl, target.at, viewTick, range);
  }

  resolveShot(pl, target, viewTick, range) {
    const p = pl.pigeon;
    const [mx, my, mz] = mouthOf(p.x, p.y, p.z, p.yaw);
    let dx = target[0] - mx, dy = target[1] - my, dz = target[2] - mz;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    let t = rayWorld(mx, my, mz, dx, dy, dz, range);
    let hit = null;
    const at = this.positionsAt(viewTick);
    for (const o of this.pigeonList) {
      if (o === p) continue;
      const d = rayPigeon(mx, my, mz, dx, dy, dz, ...at(o.id));
      if (d < t) { t = d; hit = o; }
    }
    this.events.push({
      e: 'shot', id: p.id, from: [mx, my, mz], to: [mx + dx * t, my + dy * t, mz + dz * t], hit: hit ? hit.id : 0,
    });
    for (const o of this.players.values()) if (o.bot && o !== pl && o.pigeon) hearShot(o.hunter, o.pigeon, p);
    if (hit) this.kill(hit, pl);
  }

  kill(p, by) {
    const victim = p.owner ? this.players.get(p.owner) : null;
    this.pigeons.delete(p.id);
    this._list = null;
    const points = victim ? C.PLAYER_KILL_POINTS : C.NPC_KILL_POINTS;
    if (this.scoring) {
      by.score += points;
      if (victim) { by.kills++; victim.deaths++; } else by.innocents++;
    }
    if (victim) {
      Object.assign(victim, { pigeon: null, respawnT: C.RESPAWN_TIME, spookT: 0, killedBy: by.name });
    } else {
      by.spookT = C.SPOOK_TIME;
    }
    this.events.push({
      e: 'kill', id: p.id, by: by.id, victim: victim ? victim.id : null, points: this.scoring ? points : 0,
    });
  }
}
