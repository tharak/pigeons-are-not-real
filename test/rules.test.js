import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../public/shared/config.js';
import { Game } from '../public/shared/game.js';
import { SOLIDS } from '../public/shared/map.js';
import { dist2d, yawTo } from '../public/shared/math.js';
import { carryOut } from '../public/shared/missions.js';
import { cameraFor, isBare, stepBody, newBody, visibleState } from '../public/shared/physics.js';
import { Room } from '../public/shared/room.js';
import { inSight } from '../public/src/mark.js';

const still = { m: null, r: false, j: false, a: 0 };
const put = (p, x, z) => Object.assign(p, { x, y: 0, z, vy: 0, speed: 0, grounded: true, act: 0, actT: 0, fly: null });

/** Yaw and pitch that put a player's crosshair on a bird. */
function aimAt(p, o) {
  let yaw = yawTo(p.x, p.z, o.x, o.z), pitch = 0;
  for (let i = 0; i < 30; i++) {
    const cam = cameraFor(p.x, p.y, p.z, yaw, pitch);
    yaw = yawTo(cam.x, cam.z, o.x, o.z);
    pitch = Math.atan2(o.y + 0.45 - cam.y, dist2d(cam.x, cam.z, o.x, o.z));
  }
  return { y: yaw, p: pitch };
}

/** An empty stretch of roof with two players and, if asked, a flock. */
function duel({ npcs = 0 } = {}) {
  const g = new Game({ seed: 7, npcs });
  const a = g.addPlayer('a', 'Ann'), b = g.addPlayer('b', 'Bob');
  g.npcTarget = 0;
  put(a.pigeon, 2, 0);
  put(b.pigeon, 10, 0);
  a.pigeon.cool = b.pigeon.cool = 0;
  return { g, a, b };
}
const land = (g) => { while (g.bolts.length) g.moveBolts(); }; // the shots arrive while everyone stands still
const fireAt = (g, pl, o, charge = 1) => {
  pl.pigeon.charge = charge;
  g.command(pl.id, { ...still, f: true, ...aimAt(pl.pigeon, o) });
  land(g);
};

test('shooting the other player scores and does not scare the flock', () => {
  const { g, a, b } = duel();
  fireAt(g, a, b.pigeon);
  assert.equal(a.score, C.PLAYER_KILL_POINTS);
  assert.equal(a.kills, 1);
  assert.equal(b.pigeon, null);
  assert.equal(b.killedBy, 'Ann');
  assert.equal(a.spookT, 0);
});

test('shooting an NPC costs points and scares the flock', () => {
  const { g, a, b } = duel();
  const npc = g.addNpc(6, 4);
  fireAt(g, a, npc);
  assert.equal(a.score, C.NPC_KILL_POINTS);
  assert.equal(a.innocents, 1);
  assert.equal(a.spookT, C.SPOOK_TIME);
  assert.ok(b.pigeon);
  assert.ok(!g.pigeons.has(npc.id));
});

test('the flock clears out around the culprit for some seconds, then settles', () => {
  const { g, a, b } = duel();
  put(b.pigeon, -25, 14);
  const flock = [];
  for (let i = 0; i < 12; i++) flock.push(g.addNpc(2 + Math.sin(i) * 3, Math.cos(i) * 3));
  const victim = g.addNpc(7.9, 1.25); // with a clear line of fire
  const mean = () => flock.reduce((s, p) => s + dist2d(p.x, p.z, a.pigeon.x, a.pigeon.z), 0) / flock.length;
  const before = mean();
  fireAt(g, a, victim);
  assert.equal(a.innocents, 1);
  for (let i = 0; i < 4 / C.DT; i++) g.step();
  assert.ok(mean() > before + 6, `the flock moved from ${before} to ${mean()}`);
  assert.ok(flock.every((p) => dist2d(p.x, p.z, a.pigeon.x, a.pigeon.z) > 6), 'nobody stays close');
  for (let i = 0; i < 6 / C.DT; i++) g.step();
  assert.equal(a.spookT, 0);
  assert.ok(flock.every((p) => p.brain.mode !== 'flee'));
});

test('a miss costs a seed but no points', () => {
  const { g, a } = duel();
  g.command('a', { ...still, f: true, y: Math.PI, p: 0.3 });
  assert.equal(a.pigeon.seeds, C.START_SEEDS - 1);
  assert.equal(a.score, 0);
  assert.equal(a.spookT, 0);
});

test('no seeds, no shot; eating at a pile gives one back', () => {
  const { g, a, b } = duel();
  a.pigeon.seeds = 0;
  fireAt(g, a, b.pigeon);
  assert.ok(b.pigeon);
  g.food = [{ id: 1, x: 2.5, z: 0, n: 5 }];
  g.command('a', { ...still, a: C.ACT_EAT });
  assert.equal(visibleState(a.pigeon), C.S_EAT);
  for (let i = 0; i < C.EAT_TIME / C.DT + 1; i++) g.command('a', still);
  assert.equal(a.pigeon.seeds, 1);
  assert.equal(g.food[0].n, 4);
});

test('eating away from food is only a peck', () => {
  const p = newBody();
  stepBody(p, { ...still, a: C.ACT_EAT }, []);
  assert.equal(p.act, C.ACT_PECK);
});

test('walls stop bullets', () => {
  const { g, a, b } = duel();
  const hut = SOLIDS.find((s) => s.kind === 'hut');
  put(a.pigeon, hut.x, hut.z + hut.hd + 3);
  put(b.pigeon, hut.x, hut.z - hut.hd - 2);
  fireAt(g, a, b.pigeon);
  assert.ok(b.pigeon);
});

test('a killed player comes back inside a bird that was already there', () => {
  const { g, a, b } = duel();
  for (let i = 0; i < 10; i++) g.addNpc(-20 + i * 2, 10);
  const ids = new Set(g.pigeons.keys());
  fireAt(g, a, b.pigeon);
  for (let i = 0; i < C.RESPAWN_TIME / C.DT + 1; i++) g.step();
  assert.ok(b.pigeon);
  assert.ok(ids.has(b.pigeon.id));
  assert.equal(b.pigeon.seeds, C.START_SEEDS);
});

test('the laser reaches farther the longer it is charged', () => {
  const shootFrom = (dist, seconds) => {
    const { g, a, b } = duel();
    put(a.pigeon, -4, -12, 0);
    put(b.pigeon, -4 + dist, -12);
    for (let i = 0; i < Math.round(seconds * C.TICK_RATE); i++) g.command('a', { ...still, h: true });
    g.command('a', { ...still, f: true, ...aimAt(a.pigeon, b.pigeon) });
    land(g);
    return a.kills;
  };
  assert.equal(shootFrom(5, 0), 1, 'a tap reaches a neighbour');
  assert.equal(shootFrom(15, 0), 0, 'but not across the roof');
  assert.equal(shootFrom(15, 0.3), 0);
  assert.equal(shootFrom(15, 0.6), 1);
  assert.equal(shootFrom(30, 0.6), 0);
  assert.equal(shootFrom(30, C.CHARGE_TIME), 1, 'a full charge does');
});

test('a shot takes time to arrive, so a runner is hit only by aiming ahead', () => {
  const shootAt = (lead) => {
    const { g, a, b } = duel();
    put(a.pigeon, -4, -12);
    put(b.pigeon, 11, -12);
    Object.assign(b.pigeon, { yaw: 0, speed: C.RUN_SPEED });
    a.pigeon.charge = 1;
    const mark = { ...b.pigeon, z: b.pigeon.z + lead };
    g.command('a', { ...still, f: true, ...aimAt(a.pigeon, mark) });
    let ticks = 0;
    while (g.bolts.length) {
      g.command('b', { ...still, m: 0, r: true });
      g.step();
      ticks++;
    }
    return { hit: a.kills === 1, ticks };
  };
  assert.equal(shootAt(0).hit, false, 'straight at it misses');
  const { hit, ticks } = shootAt(C.RUN_SPEED * 14.5 / C.BOLT_SPEED);
  assert.ok(hit, 'where it is going hits');
  assert.ok(Math.abs(ticks - 14.5 / C.BOLT_SPEED * C.TICK_RATE) <= 2, `after ${ticks} ticks`);
});

test('a double hop clears a shot aimed at a bird on the ground', () => {
  // the target hops 0.1 s after the shot, and again `gap` ticks later (0: not at all)
  const survives = (height, dist, gap) => {
    const { g, a, b } = duel();
    put(a.pigeon, -4, -12);
    put(b.pigeon, -4 + dist, -12);
    a.pigeon.yaw = Math.PI / 2;
    g.launch(a, [-4 + dist, height, -12], 30);
    for (let i = 0; g.bolts.length; i++) {
      g.command('b', { ...still, j: i === 3 || (gap > 0 && i === 3 + gap) });
      g.step();
    }
    return !!b.pigeon;
  };
  for (const height of [0.45, 0.7, 0.95]) {
    for (const [dist, gap] of [[10, 3], [10, 5], [12, 8]]) assert.ok(survives(height, dist, gap), `aimed ${height} high, ${dist} m, ${gap} ticks`);
  }
  assert.equal(survives(0.95, 10, 0), false, 'one hop is not enough for a shot at the head');
  assert.equal(survives(0.45, 4, 3), false, 'nor is there time for anything up close');
});

test('one hop in the air for each time off the ground', () => {
  const p = newBody(2, 0);
  const jump = { ...still, j: true };
  let hops = 0, top = 0;
  for (let i = 0; i < 25; i++) { // the button is hammered
    hops += stepBody(p, i % 4 ? still : jump, []).hopped;
    top = Math.max(top, p.y);
  }
  assert.equal(hops, 2);
  assert.ok(top > 1.4 && top < 2, `reached ${top.toFixed(2)} m`);
  while (!p.grounded) stepBody(p, still, []);
  assert.ok(stepBody(p, jump, []).hopped, 'back on the ground it starts over');

  const edge = Object.assign(newBody(2, 0), { y: 0.6 }); // just walked off something
  stepBody(edge, still, []);
  assert.equal(edge.grounded, false);
  assert.ok(stepBody(edge, jump, []).hopped);
  assert.ok(!stepBody(edge, jump, []).hopped);
});

test('a shot still counts when the shooter is gone by the time it lands', () => {
  const { g, a, b } = duel();
  Object.assign(a.pigeon, { charge: 1 });
  g.command('a', { ...still, f: true, ...aimAt(a.pigeon, b.pigeon) });
  g.kill(a.pigeon, b);
  land(g);
  assert.equal(a.kills, 1);
  assert.equal(b.kills, 1);
  assert.equal(b.pigeon, null);
});

test('computer opponents know a robot only when its disguise drops', () => {
  const g = new Game({ seed: 3, npcs: 0 });
  const bot = g.addPlayer('bot', 'Bot', { bot: true }), me = g.addPlayer('me', 'Me');
  g.npcTarget = 0;
  const doubt = (bare) => {
    bot.hunter.suspicion.clear();
    for (let i = 0; i < 2 * C.TICK_RATE; i++) {
      put(bot.pigeon, -4, -8);
      put(me.pigeon, -1, -8);
      Object.assign(me.pigeon, { stillT: 0, movingT: 0, bare });
      bot.pigeon.seeds = 0; // look, do not shoot
      me.mission = null; me.missionT = 9;
      g.step();
    }
    return bot.hunter.suspicion.get(me.pigeon.id) || 0;
  };
  assert.equal(doubt(0), 0, 'up close, it passes for a pigeon');
  assert.ok(doubt(1) > 0.75, 'bare, it does not');
});

/** Someone with this mission and nothing else to think about. */
const sent = (mission) => { const { g, a } = duel({ npcs: 3 }); g.scoring = true; a.mission = { have: 0, ...mission }; return { g, a, p: a.pigeon }; };

test('pecking beside a vent bugs it, and pecking elsewhere does not', () => {
  const vent = SOLIDS.find((s) => s.kind === 'vent'), { g, a, p } = sent({ kind: 'bug', place: vent, x: vent.x, z: vent.z, need: C.BUG_PECKS });
  const peck = () => { g.command('a', { ...still, a: C.ACT_PECK }); for (let i = 0; i < 25; i++) { g.command('a', still); g.step(); } };
  peck();
  assert.equal(a.mission.have, 0);
  put(p, vent.x + vent.r + 0.6, vent.z);
  for (let i = 0; i < C.BUG_PECKS; i++) { assert.equal(p.bare, 0); peck(); }
  assert.equal(a.missions, 1);
  assert.equal(a.score, C.MISSION_POINTS);
});

test('you are told that you are there exactly where pecking counts', () => {
  const room = new Room({ seed: 1, npcs: 5 });
  let snap;
  for (const id of ['a', 'b']) room.join(id, id, (m) => { if (id === 'a') snap = m; });
  for (let i = 0; i < 10; i++) room.tick();
  const { game: g } = room, a = g.players.get('a'), p = a.pigeon, vent = SOLIDS.find((s) => s.kind === 'vent'), ac = SOLIDS.find((s) => s.kind === 'ac');
  for (const [s, edge] of [[vent, vent.r], [ac, ac.hw]]) for (const [gap, want] of [[C.BUG_REACH - 0.1, true], [C.BUG_REACH + 0.1, false]]) {
    a.mission = { kind: 'bug', place: s, x: s.x, z: s.z, have: 0, need: C.BUG_PECKS };
    put(p, s.x + edge + gap, s.z);
    room.broadcast();
    assert.equal(inSight(snap.me.mission, p, new Map(), 0).there, want, `${s.kind}, ${gap.toFixed(1)} m from its side`);
    carryOut(a.mission, p, g, true);
    assert.equal(a.mission.have, want ? 1 : 0);
  }
});

test('a finished mission drops the disguise for a moment, where all can see it', () => {
  const s = SOLIDS.find((q) => q.kind === 'skylight'), { g, a, p } = sent({ kind: 'watch', place: s, x: s.x, z: s.z, need: C.WATCH_TIME });
  Object.assign(put(p, s.x, s.z), { y: s.y1 });
  g.events = [];
  for (let i = 0; i < (C.WATCH_TIME + 0.2) * C.TICK_RATE; i++) { g.command('a', still); g.step(); }
  assert.equal(a.missions, 1);
  assert.ok(isBare(p));
  assert.ok(g.events.some((e) => e.e === 'bare' && !e.to) && g.events.some((e) => e.e === 'mission' && e.to === 'a'));
  for (let i = 0; i < C.BARE_TIME * C.TICK_RATE + 1; i++) g.step();
  assert.ok(!isBare(p));
});

test('following a bird takes time near it, and ends when that bird is gone', () => {
  const { g, a, p } = sent({}), o = g.pigeonList.find((q) => !q.owner);
  a.mission = { kind: 'tail', bird: o.id, x: 0, z: 0, have: 0, need: C.TAIL_TIME };
  for (let i = 0; i < 30; i++) { put(p, o.x + 1, o.z); g.step(); }
  assert.ok(a.mission.have > 0.7);
  g.pigeons.delete(o.id); g._list = null;
  g.step();
  assert.equal(a.mission, null);
  assert.equal(a.missions, 0);
});

test('computer opponents carry out missions too', () => {
  const g = new Game({ seed: 5 });
  for (let i = 0; i < 4; i++) g.addPlayer(`b${i}`, 'B', { bot: true });
  for (let i = 0; i < 150 * C.TICK_RATE; i++) { g.step(); g.events = []; }
  assert.ok([...g.players.values()].reduce((n, q) => n + q.missions, 0) >= 3);
});

test('a charge is lost when let go, and needs a seed and a cool laser', () => {
  const { g, a } = duel();
  const p = a.pigeon;
  g.command('a', { ...still, h: true });
  assert.ok(p.charge > 0);
  g.command('a', still);
  assert.equal(p.charge, 0);
  p.cool = 0.5;
  g.command('a', { ...still, h: true });
  assert.equal(p.charge, 0);
  Object.assign(p, { cool: 0, seeds: 0 });
  g.command('a', { ...still, h: true });
  assert.equal(p.charge, 0);
});

test('one call sets the whole flock cooing, without naming the caller', () => {
  const room = new Room({ seed: 1 });
  const heard = { a: [], b: [] };
  for (const id of ['a', 'b']) room.join(id, id, (m) => heard[id].push(...(m.ev || []).filter((e) => e.e === 'coo')));
  const call = (s) => { room.receive('a', { t: 'cmd', s, m: null, c: 1 }); for (let i = 0; i < 4; i++) room.tick(); };
  call(1);
  assert.deepEqual(heard, { a: [{ e: 'coo' }], b: [{ e: 'coo' }] });
  call(2);
  assert.equal(heard.b.length, 1, 'they need a breath first');
  for (let i = 0; i < C.COO_PAUSE * C.TICK_RATE; i++) room.tick();
  call(3);
  assert.equal(heard.b.length, 2);
});

test('NPCs walk, run, peck, eat and hop, never shoot, and stay on the roof', () => {
  const g = new Game({ seed: 3 });
  const seen = new Set();
  let perched = 0;
  for (let i = 0; i < 120 / C.DT; i++) {
    g.step();
    for (const p of g.pigeonList) {
      if (p.fly) continue;
      seen.add(visibleState(p));
      if (p.grounded && p.y > 0.3) perched++;
      assert.ok(Math.abs(p.x) < C.ROOF_X && Math.abs(p.z) < C.ROOF_Z && p.y >= 0 && p.y < 2.5); // a double hop off a planter
    }
  }
  for (const s of [C.S_IDLE, C.S_WALK, C.S_RUN, C.S_PECK, C.S_EAT, C.S_AIR]) assert.ok(seen.has(s), `state ${s}`);
  assert.ok(perched > 0, 'some hop onto things');
  assert.equal(g.events.filter((e) => e.e === 'shot').length, 0);
  assert.equal(g.pigeons.size, C.NPC_COUNT);
});

test('killed NPCs are replaced by birds flying in', () => {
  const g = new Game({ seed: 5, npcs: 20 });
  const pl = g.addPlayer('a', 'Ann');
  g.addPlayer('b', 'Bob');
  for (let i = 0; i < 3; i++) g.kill(g.pigeonList.find((p) => !p.owner), pl);
  for (let i = 0; i < 25 / C.DT; i++) g.step();
  assert.equal(g.pigeonList.filter((p) => !p.owner && !p.fly).length, 20);
});

test('players look like any pigeon until they charge, and nothing says who is who', () => {
  const room = new Room({ seed: 1 });
  const got = {};
  for (const id of ['a', 'b']) room.join(id, id, (m) => { got[id] = m; });
  for (let i = 0; i < 10; i++) room.tick();
  const mine = got.a.me.id, theirs = got.b.me.id;
  assert.ok(mine && theirs && mine !== theirs);
  assert.deepEqual(got.a.birds, got.b.birds);
  assert.ok(got.a.birds.every((q) => q.length === 7));
  const robots = () => got.a.birds.filter((q) => q[1] >= C.LOOKS).map((q) => q[0]);
  assert.deepEqual(robots(), []);
  for (let i = 0; i < 120; i++) room.tick();
  assert.ok(got.a.me.mission && got.b.me.mission);
  const { birds, ...rest } = got.a;
  assert.ok(!JSON.stringify(rest).includes(String(theirs)), 'the other bird is not singled out');
  room.game.players.get('b').pigeon.charge = 0.5;
  room.broadcast();
  assert.deepEqual(robots(), [theirs]);
});

test('a player cannot outrun time by flooding commands', () => {
  const room = new Room({ seed: 1, npcs: 5 });
  room.join('a', 'a', () => {});
  const p = room.game.players.get('a').pigeon;
  put(p, -2, 0);
  let s = 0;
  for (let i = 0; i < 60; i++) {
    for (let k = 0; k < 5; k++) room.receive('a', { t: 'cmd', s: ++s, m: Math.PI / 2, r: 1 });
    room.tick();
  }
  assert.ok(p.x + 2 < C.RUN_SPEED * 2 * 1.15, `went ${p.x + 2}`);
});

test('bad input is ignored', () => {
  const room = new Room({ seed: 1, npcs: 5 });
  room.join('a', '<b>\u202e  x</b>\n', () => {});
  assert.equal(room.game.players.get('a').name, '<b> x</b>');
  for (const m of [null, 5, {}, { t: 'cmd' }, { t: 'cmd', s: 1, m: 'NaN', y: null, p: {}, f: 1, k: 1e99, a: 9 }]) room.receive('a', m);
  for (let i = 0; i < 10; i++) room.tick();
  assert.ok(Number.isFinite(room.game.players.get('a').pigeon.x));
});

test('a match starts with two players, ends on the clock and starts again', () => {
  const room = new Room({ seed: 1, npcs: 5 });
  let last;
  room.join('a', 'a', (m) => { last = m; });
  for (let i = 0; i < 4; i++) room.tick();
  assert.equal(last.phase, 'waiting');
  room.join('b', 'b', () => {});
  for (let i = 0; i < 4; i++) room.tick();
  assert.equal(last.phase, 'playing');
  room.game.players.get('a').score = 300;
  room.time = 0.1;
  for (let i = 0; i < 6; i++) room.tick();
  assert.equal(last.phase, 'over');
  assert.equal(last.table[0][2], 300);
  room.time = 0.05;
  for (let i = 0; i < 6; i++) room.tick();
  assert.equal(last.phase, 'playing');
  assert.equal(last.table[0][2], 0);
});
