import assert from 'node:assert/strict';
import { test } from 'node:test';
import * as C from '../public/shared/config.js';
import { dist2d, yawTo } from '../public/shared/math.js';
import { cameraFor } from '../public/shared/physics.js';
import { Room } from '../public/shared/room.js';
import { Predictor, Timeline } from '../public/src/world.js';

/**
 * One player on a delayed connection shoots at another who is running past,
 * aiming ahead of what is on the screen by as far as it runs while the shot
 * flies. Returns what the server made of it.
 */
function shootAcross(oneWay, jitter = 0) {
  const room = new Room({ seed: 2, npcs: 4 });
  const toClient = [], toServer = [];
  let now = 0, k = 0;
  const wait = () => oneWay + (jitter ? (k++ * 7) % (jitter + 1) : 0);
  room.join('a', 'a', (m) => toClient.push({ at: now + wait(), m: structuredClone(m) }));
  room.join('b', 'b', () => {});
  room.tick();
  const g = room.game, a = g.players.get('a'), b = g.players.get('b');
  for (const p of g.pigeonList) if (!p.owner) Object.assign(p, { x: -26, z: -2, y: 0 });
  Object.assign(a.pigeon, { x: 3, z: 1.5, cool: 0 });
  Object.assign(b.pigeon, { x: 14, z: -3, yaw: Math.PI });

  const line = new Timeline(4), me = new Predictor();
  let snap = null, gap = 0, drift = 0;
  for (now = 1; now < 90 && b.pigeon; now++) {
    while (toClient.length && toClient[0].at <= now) {
      const { m } = toClient.shift();
      if (m.t !== 'snap') continue;
      const before = me.body && { ...me.body };
      snap = m;
      line.push(m);
      me.accept(m.me, []);
      if (before && now > 30) drift = Math.max(drift, dist2d(before.x, before.z, me.body.x, me.body.z));
    }
    line.advance(C.DT);
    room.receive('b', { t: 'cmd', s: now, m: now % 60 < 30 ? 0 : Math.PI, r: 1 }); // back and forth
    if (snap && me.body) {
      const cmd = { m: now < 40 ? 0.4 : null, r: false, j: false, a: 0, h: now < 50, f: now === 50, y: 0, p: 0 };
      if (cmd.f) {
        let seen;
        line.each((id, look, x, y, z) => { if (id === b.pigeon.id) seen = { x, z }; });
        gap = dist2d(seen.x, seen.z, b.pigeon.x, b.pigeon.z);
        seen.z -= C.RUN_SPEED * dist2d(me.body.x, me.body.z, seen.x, seen.z) / C.BOLT_SPEED;
        for (let i = 0; i < 30; i++) {
          const cam = cameraFor(me.body.x, me.body.y, me.body.z, cmd.y, cmd.p);
          cmd.y = yawTo(cam.x, cam.z, seen.x, seen.z);
          cmd.p = Math.atan2(0.45 - cam.y, dist2d(cam.x, cam.z, seen.x, seen.z));
        }
      }
      const { s } = me.step(cmd, []);
      toServer.push({ at: now + wait(), m: { t: 'cmd', s, m: cmd.m, r: 0, j: 0, a: 0, h: +cmd.h, f: +cmd.f, y: cmd.y, p: cmd.p, k: line.now } });
    }
    while (toServer.length && toServer[0].at <= now) room.receive('a', toServer.shift().m);
    room.tick();
  }
  return { hit: a.kills === 1, gap, drift };
}

test('shots land on a running target from another continent', () => {
  // ticks are 33 ms: a round trip of about 130, 200 and 130 to 200 ms with jitter
  for (const [oneWay, jitter] of [[2, 0], [3, 0], [2, 1]]) {
    const r = shootAcross(oneWay, jitter);
    assert.ok(r.gap > 0.6, `the target had already moved on by ${r.gap.toFixed(2)}`);
    assert.ok(r.hit, `hit with ${oneWay} ticks each way`);
    assert.ok(r.drift < 0.05, `own bird stays where it was drawn (moved ${r.drift.toFixed(3)})`);
  }
});
