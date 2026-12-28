// One rooftop with its players: takes messages in, sends snapshots out, runs the
// match clock. The transport is whatever `send` function a player joined with, a
// WebSocket on the server or a plain callback in a practice match.
import * as C from './config.js';
import { Game } from './game.js';
import { clamp } from './math.js';
import { inPlace } from './missions.js';
import { BODY_KEYS, PITCH_MAX, PITCH_MIN, outfitOf, visibleState } from './physics.js';

const BOT_NAMES = ['Gertrude', 'Sir Coos', 'Crumbsworth', 'Beaky', 'Lord Flap', 'Dovetail', 'Pidge'];
const round = (v) => Math.round(v * 100) / 100;
const finite = (v) => typeof v === 'number' && Number.isFinite(v);

export const cleanName = (s) =>
  String(s ?? '').replace(/[^\p{L}\p{M}\p{N}\p{P}\p{Zs}\p{S}]/gu, '').replace(/\s+/g, ' ').trim().slice(0, 16) || 'Pigeon';

const cleanHat = (h) => { const n = parseInt(h, 10); return n >= 0 && n < C.HATS.length ? n : -1; };

export class Room {
  constructor({ bots = 0, minPlayers = 2, seed, npcs } = {}) {
    this.game = new Game({ seed, npcs });
    this.minPlayers = minPlayers;
    this.clients = new Map();
    this.phase = 'waiting';
    this.time = 0;
    this.game.scoring = false;
    for (let i = 0; i < bots; i++) this.game.addPlayer(`bot${i + 1}`, BOT_NAMES[i % BOT_NAMES.length], { bot: true });
  }

  get full() { return this.game.players.size >= C.MAX_PLAYERS; }

  /** hat: an index into HATS, or anything else for any hat. */
  join(id, name, send, hat) {
    this.clients.set(id, { send, queue: [], budget: 6, ack: 0, events: [], viewTick: 0 });
    this.game.addPlayer(id, this.freeName(cleanName(name)), { hat: cleanHat(hat) });
    send({ t: 'hello', you: id });
  }

  freeName(name) {
    const taken = new Set([...this.game.players.values()].map((p) => p.name));
    if (!taken.has(name)) return name;
    for (let i = 2; ; i++) if (!taken.has(`${name} ${i}`)) return `${name} ${i}`;
  }

  leave(id) {
    this.clients.delete(id);
    this.game.removePlayer(id);
  }

  /** A command from a player. Everything in it is untrusted. */
  receive(id, msg) {
    const c = this.clients.get(id);
    if (!c || !msg || msg.t !== 'cmd' || !Number.isInteger(msg.s)) return;
    c.queue.push({
      s: msg.s,
      view: finite(msg.k) ? msg.k : this.game.tick,
      cmd: {
        m: finite(msg.m) ? msg.m : null,
        r: msg.r === 1,
        j: msg.j === 1,
        a: msg.a === C.ACT_PECK || msg.a === C.ACT_EAT ? msg.a : 0,
        c: msg.c === 1,
        h: msg.h === 1,
        f: msg.f === 1 && finite(msg.y) && finite(msg.p),
        y: finite(msg.y) ? msg.y : 0,
        p: finite(msg.p) ? clamp(msg.p, PITCH_MIN, PITCH_MAX) : 0,
      },
    });
    if (c.queue.length > 12) c.queue.shift();
  }

  tick() {
    const g = this.game;
    for (const [id, c] of this.clients) {
      // One command per tick on average. The budget lets a player whose
      // packets arrived late catch up, but nobody can move faster than time.
      c.budget = Math.min(6, c.budget + 1);
      for (let n = c.queue.length > 3 ? 2 : 1; n > 0 && c.queue.length && c.budget >= 1; n--) {
        const q = c.queue.shift();
        c.budget--;
        c.ack = q.s;
        if (this.phase !== 'over') g.command(id, q.cmd, q.view);
      }
    }
    if (this.phase !== 'over') g.step();
    else g.tick++;
    this.clock();

    for (const c of this.clients.values()) c.events.push(...g.events);
    g.events = [];
    if (g.tick % C.SNAPSHOT_EVERY === 0) this.broadcast();
  }

  clock() {
    const enough = this.game.players.size >= this.minPlayers;
    this.time = Math.max(0, this.time - C.DT);
    if (this.phase === 'waiting' && enough) this.start();
    else if (this.phase === 'playing') {
      if (!enough) this.wait();
      else if (this.time <= 0) { this.phase = 'over'; this.time = C.RESULTS_TIME; }
    } else if (this.phase === 'over' && this.time <= 0) {
      if (enough) this.start();
      else this.wait();
    }
  }

  start() {
    this.phase = 'playing';
    this.time = C.MATCH_TIME;
    this.game.scoring = true;
    this.game.newRound();
  }

  wait() {
    this.phase = 'waiting';
    this.time = 0;
    this.game.scoring = false;
  }

  broadcast() {
    const g = this.game;
    // nothing here says which of them are players
    const birds = [...g.pigeonList].sort((a, b) => a.id - b.id)
      .map((p) => [p.id, outfitOf(p), round(p.x), round(p.y), round(p.z), round(p.yaw % (Math.PI * 2)), visibleState(p)]);
    const food = g.food.map((f) => [f.id, round(f.x), round(f.z), f.n]);
    const table = [...g.players.values()]
      .map((p) => [p.id, p.name, p.score, p.kills, p.innocents, p.missions])
      .sort((a, b) => b[2] - a[2]);
    for (const [id, c] of this.clients) {
      const pl = g.players.get(id), p = pl.pigeon, m = p && pl.mission; // nobody else hears of it
      c.send({
        t: 'snap', k: g.tick, birds, food, table,
        phase: this.phase, time: round(this.time),
        ev: c.events.filter((e) => !e.to || e.to === id),
        me: {
          ack: c.ack, id: p ? p.id : 0, body: p ? BODY_KEYS.map((k) => p[k]) : null,
          spook: round(pl.spookT), respawn: round(Math.max(0, pl.respawnT)), killedBy: pl.killedBy,
          ...(m && { mission: { k: m.kind, x: m.place.x, z: m.place.z, have: round(m.have), need: m.need, t: round(m.t), run: round(m.run ?? 0), there: inPlace(m, p) } }),
        },
      });
      c.events = [];
    }
  }
}
