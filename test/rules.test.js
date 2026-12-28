import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../public/shared/config.js';
import { Game } from '../public/shared/game.js';
import { CROSSES, FUSES, SOLIDS } from '../public/shared/map.js';
import { dist2d, yawTo } from '../public/shared/math.js';
import { carryOut, dashTime, looksBusy, newMission } from '../public/shared/missions.js';
import { cameraFor, stepBody, newBody, outfitOf, visibleState } from '../public/shared/physics.js';
import { findPath, isFree } from '../public/shared/nav.js';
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
const land = (g) => { while (g.shots.length) g.moveShots(); }; // the shots arrive while everyone stands still
const fireAt = (g, pl, o) => {
  g.command(pl.id, { ...still, h: true, f: true, ...aimAt(pl.pigeon, o) });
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
  g.command('a', { ...still, h: true, f: true, y: Math.PI, p: 0.3 });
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

test('the musket fires at once, only when it is out, and then has to be loaded', () => {
  const { g, a } = duel(), p = a.pigeon, up = { ...still, h: true, y: 0, p: 0 };
  g.command('a', { ...up, h: false, f: true });
  assert.equal(p.seeds, C.START_SEEDS, 'nothing happens while it is put away');
  g.command('a', { ...up, f: true });
  assert.equal(p.seeds, C.START_SEEDS - 1, 'no wait before the first shot');
  let ticks = 0;
  for (; p.seeds === C.START_SEEDS - 1; ticks++) g.command('a', { ...up, f: true });
  assert.ok(Math.abs(ticks - C.RELOAD_TIME * C.TICK_RATE) <= 1, `the next one after ${ticks} ticks`);
});

test('others see a musket exactly while its owner aims, and for a moment after a shot', () => {
  const { g, a } = duel(), p = a.pigeon, aim = { ...still, h: true, y: 1, p: 0 };
  const seen = (cmd) => { g.command('a', cmd); return visibleState(p); };
  assert.equal(seen(still), C.S_IDLE);
  assert.equal(seen(aim), C.S_AIM);
  assert.equal(seen({ ...aim, m: 0 }), C.S_AIM, 'on the move as well');
  assert.equal(seen(still), C.S_IDLE);
  assert.equal(seen({ ...aim, f: true }), C.S_AIM);
  let ticks = 1;
  while (seen(still) === C.S_AIM) ticks++;
  assert.ok(Math.abs(ticks - C.SHOT_PLANT * C.TICK_RATE) <= 1, `a quick shot shows it for ${ticks} ticks`);
  assert.equal(seen({ ...still, j: true }), C.S_AIR);
  assert.equal(seen(aim), C.S_AIR, 'not in the air');
});

test('someone who aims faces where they look, and walks slowly any way they like', () => {
  const p = newBody(2, 0);
  for (let i = 0; i < C.TICK_RATE; i++) stepBody(p, { ...still, h: true, m: Math.PI / 2, r: true, y: 0, p: 0 }, []);
  assert.ok(Math.abs(p.yaw) < 0.01);
  assert.ok(Math.abs(p.z) < 0.01 && p.x > 2.9 && p.x - 2 <= C.AIM_SPEED, `got to ${p.x.toFixed(2)}, ${p.z.toFixed(2)}`);
});

test('the musket reaches across the roof, up to a point', () => {
  const kills = (dist) => {
    const { g, a, b } = duel();
    put(a.pigeon, -14, -11);
    put(b.pigeon, -14 + dist, -11);
    fireAt(g, a, b.pigeon);
    return a.kills;
  };
  assert.equal(kills(1), 1);
  assert.equal(kills(C.MUSKET_RANGE - 1), 1);
  assert.equal(kills(C.MUSKET_RANGE + 2), 0);
});

test('a shot startles the birds around it, and only those', () => {
  const { g, a, b } = duel();
  put(b.pigeon, 25, 18);
  const flock = [[0, 3], [5, 4], [2, -4], [-1, 0], [6, -2]].map(([x, z]) => g.addNpc(x, z)), far = g.addNpc(-24, 14);
  for (const p of [...flock, far]) p.brain.t = 9;
  g.command('a', { ...still, h: true, f: true, y: 0, p: 0.5 });
  const away = () => flock.map((p) => dist2d(p.x, p.z, a.pigeon.x, a.pigeon.z)), before = away();
  for (let i = 0; i < C.BANG_TIME * C.TICK_RATE; i++) g.step();
  assert.ok(away().every((d, i) => d > before[i] + 2), `${before} became ${away()}`);
  assert.ok(dist2d(far.x, far.z, -24, 14) < 0.5);
  assert.equal(a.spookT, 0, 'nobody was shot, so nobody is to blame');
  for (let i = 0; i < C.TICK_RATE; i++) g.step();
  assert.ok(flock.every((p) => p.brain.mode !== 'flee'));
});

test('a shot takes time to arrive, so a runner is hit only by aiming ahead', () => {
  const shootAt = (lead) => {
    const { g, a, b } = duel();
    put(a.pigeon, -4, -12);
    put(b.pigeon, 11, -12);
    Object.assign(b.pigeon, { yaw: 0, speed: C.RUN_SPEED });
    const mark = { ...b.pigeon, z: b.pigeon.z + lead };
    g.command('a', { ...still, h: true, f: true, ...aimAt(a.pigeon, mark) });
    let ticks = 0;
    while (g.shots.length) {
      g.command('b', { ...still, m: 0, r: true });
      g.step();
      ticks++;
    }
    return { hit: a.kills === 1, ticks };
  };
  assert.equal(shootAt(0).hit, false, 'straight at it misses');
  const { hit, ticks } = shootAt(C.RUN_SPEED * 14.5 / C.BALL_SPEED);
  assert.ok(hit, 'where it is going hits');
  assert.ok(Math.abs(ticks - 14.5 / C.BALL_SPEED * C.TICK_RATE) <= 2, `after ${ticks} ticks`);
});

test('a double hop clears a shot aimed at a bird on the ground', () => {
  // the target hops 0.1 s after the shot, and again `gap` ticks later (0: not at all)
  const survives = (height, dist, gap) => {
    const { g, a, b } = duel();
    put(a.pigeon, -4, -12);
    put(b.pigeon, -4 + dist, -12);
    a.pigeon.yaw = Math.PI / 2;
    g.launch(a, [-4 + dist, height, -12], 30);
    for (let i = 0; g.shots.length; i++) {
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
  g.command('a', { ...still, h: true, f: true, ...aimAt(a.pigeon, b.pigeon) });
  g.kill(a.pigeon, b);
  land(g);
  assert.equal(a.kills, 1);
  assert.equal(b.kills, 1);
  assert.equal(b.pigeon, null);
});

test('computer opponents know a player by the musket, and by missions', () => {
  const g = new Game({ seed: 3, npcs: 0 });
  const bot = g.addPlayer('bot', 'Bot', { bot: true }), me = g.addPlayer('me', 'Me');
  g.npcTarget = 0;
  const doubt = (looks) => {
    bot.hunter.suspicion.clear();
    for (let i = 0; i < 2 * C.TICK_RATE; i++) {
      put(bot.pigeon, -4, -7);
      put(me.pigeon, -1, -7);
      Object.assign(me.pigeon, { stillT: 0, movingT: 0, hops: 0, aim: false, ...looks });
      bot.pigeon.seeds = 0; // look, do not shoot
      me.mission = bot.mission = null; me.missionT = bot.missionT = 9;
      g.step();
    }
    return bot.hunter.suspicion.get(me.pigeon.id) || 0;
  };
  assert.equal(doubt({}), 0, 'up close, it passes for a pigeon');
  assert.ok(doubt({ aim: true }) > 0.75, 'with a musket, it does not');
  assert.ok(doubt({ hops: 5 }) > 0.5, 'nor while it hops on the spot');
});

/** Someone with this mission and nothing else to think about. */
const sent = (kind, place, need, more) => {
  const { g, a, b } = duel();
  put(b.pigeon, -26, 18);
  a.mission = { kind, place, need, have: 0, t: C.MISSION_TIME, ...more };
  return { g, a, p: a.pigeon };
};
/** Go on with a command, a function of the bird, until the mission ends. Returns the seconds it took. */
const until = (g, a, cmd) => {
  let n = 0;
  for (const m = a.mission; a.mission === m; n++) { g.command('a', cmd(a.pigeon)); g.step(); }
  return n * C.DT;
};

test('hopping counts on the red X only, and that many times', () => {
  const [x, z] = [CROSSES[1].x, CROSSES[1].z], { g, a, p } = sent('hop', CROSSES[1], C.HOPS);
  const hop = () => { g.command('a', { ...still, j: true }); do { g.command('a', still); g.step(); } while (!p.grounded); };
  put(p, x + C.X_REACH + 0.2, z);
  hop();
  assert.equal(a.mission.have, 0);
  put(p, x + 0.5, z);
  for (let i = 1; i < C.HOPS; i++) { hop(); assert.equal(a.mission.have, i); }
  assert.ok(looksBusy(p), 'which anyone can see');
  hop();
  assert.equal(a.missions, 1);
  assert.equal(a.score, C.MISSION_POINTS);
});

test('circles around the dish count, and going back undoes them', () => {
  const s = SOLIDS.find((q) => q.kind === 'dish'), { g, a, p } = sent('lap', s, C.LAPS);
  const round = (way) => (q) => ({ ...still, m: yawTo(s.x, s.z, q.x, q.z) + way * (Math.PI / 2 + (dist2d(s.x, s.z, q.x, q.z) - 1.6) * 0.8) });
  put(p, s.x + 1.6, s.z);
  for (let i = 0; i < 3 * C.TICK_RATE; i++) { g.command('a', round(1)(p)); g.step(); }
  const got = a.mission.have;
  assert.ok(got > 0.4 && got < 1, `${got}`);
  for (let i = 0; i < 2 * C.TICK_RATE; i++) { g.command('a', round(-1)(p)); g.step(); }
  assert.ok(a.mission.have < got - 0.2);
  const took = until(g, a, round(-1));
  assert.equal(a.missions, 1);
  assert.ok(took > 5 && took < 20, `${took.toFixed(1)} s more`);
});

test('at the fuse box one move starts the wait over', () => {
  const f = FUSES[0], { g, a, p } = sent('stare', f, C.STARE_TIME);
  put(p, f.x + Math.sin(f.yaw) * 0.7, f.z + Math.cos(f.yaw) * 0.7);
  for (let i = 0; i < 4 * C.TICK_RATE; i++) { g.command('a', still); g.step(); }
  assert.ok(a.mission.have > 3.8);
  g.command('a', { ...still, a: C.ACT_PECK });
  g.step();
  assert.equal(a.mission.have, 0);
  assert.ok(until(g, a, () => still) > C.STARE_TIME);
  assert.equal(a.missions, 1);
});

test('the memory stick has to be run from box to box: walking is too slow', () => {
  const boxes = SOLIDS.filter((q) => q.kind === 'toolbox');
  for (const from of boxes) for (const to of boxes) {
    if (from === to) continue;
    const { g, a, p } = sent('dash', from, 2, { from, to });
    put(p, from.x + (from.x > 0 ? -1.2 : 1.2), from.z);
    g.step();
    assert.equal(a.mission.have, 1);
    assert.equal(a.mission.place, to);
    assert.ok((dist2d(from.x, from.z, to.x, to.z) - 3) / C.WALK_SPEED > dashTime(from, to), 'no strolling');
    p.brain = { path: findPath(p.x, p.z, to.x + (to.x > 0 ? -1.2 : 1.2), to.z) };
    const run = (q) => {
      const l = q.brain.path;
      if (l.length > 1 && dist2d(q.x, q.z, ...l[0]) < 0.4) l.shift();
      return { ...still, m: yawTo(q.x, q.z, ...l[0]), r: true };
    };
    until(g, a, run);
    assert.equal(a.missions, 1, `from ${from.x}, ${from.z} to ${to.x}, ${to.z}`);
  }
  const { g, a, p } = sent('dash', boxes[0], 2, { from: boxes[0], to: boxes[1] });
  put(p, boxes[0].x + 1.2, boxes[0].z);
  for (let i = 0; i < (dashTime(boxes[0], boxes[1]) + 0.2) * C.TICK_RATE; i++) { put(p, p.x + 0.05, p.z); g.step(); }
  assert.equal(a.mission.have, 0, 'whoever dawdles starts again');
  assert.equal(a.mission.place, boxes[0]);
});

test('a mission that is not done in time costs points, and another follows', () => {
  const { g, a, p } = sent('stare', FUSES[0], C.STARE_TIME);
  put(p, 2, 0);
  g.events = [];
  assert.ok(Math.abs(until(g, a, () => still) - C.MISSION_TIME) < 0.1);
  assert.equal(a.score, C.LATE_POINTS);
  assert.equal(a.missions, 0);
  assert.deepEqual(g.events.filter((e) => e.e === 'mission'), [{ e: 'mission', to: 'a', done: false, points: C.LATE_POINTS }]);
  for (let i = 0; i < (C.MISSION_PAUSE + 0.1) * C.TICK_RATE; i++) g.step();
  assert.notEqual(a.mission.kind, 'stare');
});

test('every mission can be reached on foot, and is some way off', () => {
  const g = new Game({ seed: 4 }), seen = new Set();
  for (let i = 0; i < 400; i++) {
    const p = g.pigeonList[i % g.pigeonList.length], m = newMission(p, g, 'hop');
    assert.ok(m.kind !== 'hop' && dist2d(p.x, p.z, m.place.x, m.place.z) >= 7);
    seen.add(m.place);
  }
  for (const s of [...seen, ...CROSSES]) {
    const reach = s.kind === 'toolbox' ? C.TOOL_REACH + s.hw : s.kind === 'dish' ? 1.5 : 0.75, turns = [0, 1, 2, 3].map((n) => (s.yaw ?? 0) + n * Math.PI / 2);
    const spots = turns.map((r) => [s.x + Math.sin(r) * reach, s.z + Math.cos(r) * reach]).filter(([x, z]) => isFree(x, z));
    assert.ok(spots.length && findPath(0, 0, ...spots[0]), `${s.x}, ${s.z}`);
    if (s.kind === 'dish') assert.equal(spots.length, 4, 'there is a way all around it');
  }
});

test('you are told that you are there exactly where it counts', () => {
  const room = new Room({ seed: 1, npcs: 5 });
  let snap;
  for (const id of ['a', 'b']) room.join(id, id, (m) => { if (id === 'a') snap = m; });
  for (let i = 0; i < 10; i++) room.tick();
  const a = room.game.players.get('a'), p = a.pigeon, spot = CROSSES[0];
  for (const [off, want] of [[C.X_REACH - 0.1, true], [C.X_REACH + 0.1, false]]) {
    a.mission = { kind: 'hop', place: spot, have: 0, need: C.HOPS, t: 9 };
    put(p, spot.x + off, spot.z);
    room.broadcast();
    assert.equal(inSight(snap.me.mission, p, 0).there, want);
    carryOut(a.mission, p, true);
    assert.equal(a.mission.have, want ? 1 : 0);
  }
});

test('computer opponents carry out missions too', () => {
  const g = new Game({ seed: 5 });
  for (let i = 0; i < 4; i++) g.addPlayer(`b${i}`, 'B', { bot: true });
  for (let i = 0; i < 150 * C.TICK_RATE; i++) { g.step(); g.events = []; }
  assert.ok([...g.players.values()].reduce((n, q) => n + q.missions, 0) >= 3);
});

test('every pigeon wears a hat, and there are always several of each', () => {
  const g = new Game({ seed: 9 });
  for (let i = 0; i < 8; i++) g.addPlayer(`p${i}`, 'P', { hat: i % 2 ? 3 : -1 });
  for (let i = 0; i < 60; i++) { g.kill(g.pigeonList.find((p) => !p.owner), g.players.get('p0')); g.flyIn(); }
  const worn = C.HATS.map((_, hat) => g.pigeonList.filter((p) => p.hat === hat && !p.owner).length);
  assert.ok(Math.min(...worn) >= 2, `${worn}`);
});

test('players get the hat they chose, without anybody seeing a hat change', () => {
  const room = new Room({ seed: 6 });
  room.join('a', 'a', () => {}, 4);
  room.join('b', 'b', () => {}, '2'); // as it comes in an address
  const g = room.game, hats = new Map(g.pigeonList.map((p) => [p.id, p.hat]));
  room.start();
  for (let i = 0; i < 6; i++) {
    for (const [id, hat] of [['a', 4], ['b', 2]]) assert.equal(g.players.get(id).pigeon.hat, hat);
    for (const p of g.pigeonList) assert.equal(p.hat, hats.get(p.id) ?? p.hat);
    g.kill(g.players.get('a').pigeon, g.players.get('b'));
    for (let n = 0; n < (C.RESPAWN_TIME + 0.1) * C.TICK_RATE; n++) room.tick();
  }
  for (const junk of [undefined, null, 'x', 99, -5, {}, NaN]) {
    const r = new Room({ seed: 1, npcs: 12 });
    r.join('z', 'z', () => {}, junk);
    assert.equal(r.game.players.get('z').hat, -1);
    assert.ok(C.HATS[r.game.players.get('z').pigeon.hat]);
  }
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

test('players look like any other pigeon, and nothing says who is who', () => {
  const room = new Room({ seed: 1 });
  const got = {};
  for (const id of ['a', 'b']) room.join(id, id, (m) => { got[id] = m; }, 1);
  for (let i = 0; i < 130; i++) room.tick();
  const mine = got.a.me.id, theirs = got.b.me.id;
  assert.ok(mine && theirs && mine !== theirs);
  assert.deepEqual(got.a.birds, got.b.birds);
  assert.ok(got.a.birds.every((q) => q.length === 7));
  assert.ok(got.a.me.mission && got.b.me.mission);
  const { birds, ...rest } = got.a;
  assert.ok(!JSON.stringify(rest).includes(String(theirs)), 'the other bird is not singled out');
  // the same bird looks the same with and without a player inside
  const p = room.game.players.get('b').pigeon, before = outfitOf(p);
  room.game.release(room.game.players.get('b'));
  assert.equal(outfitOf(p), before);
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
