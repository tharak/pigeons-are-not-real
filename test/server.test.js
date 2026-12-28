import assert from 'node:assert/strict';
import http from 'node:http';
import { test } from 'node:test';
import { WebSocket } from 'ws';
import { LOOKS } from '../public/shared/config.js';
import { startServer } from '../server/index.js';

/** A tiny client that remembers the last snapshot. */
function connect(port, query) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?${query}`);
  const c = { ws, snap: null, refused: null };
  ws.on('message', (d) => {
    const m = JSON.parse(d);
    if (m.t === 'snap') c.snap = m;
    if (m.t === 'refused') c.refused = m.why;
  });
  return c;
}
async function until(fn, what) {
  for (let i = 0; i < 300; i++) {
    if (fn()) return;
    await new Promise((r) => setTimeout(r, 10));
  }
  assert.fail(`timed out waiting for ${what}`);
}

test('two browsers meet in a room, move, and leave', async () => {
  const s = await startServer({ port: 0 });
  try {
    const a = connect(s.port, 'room=abc&name=Ann&hat=5'), b = connect(s.port, 'room=ABC&name=Ann');
    await until(() => a.snap?.phase === 'playing' && b.snap, 'the match');
    assert.deepEqual(a.snap.table.map((r) => r[1]).sort(), ['Ann', 'Ann 2']);

    const outfit = a.snap.birds.find((q) => q[0] === a.snap.me.id)[1];
    assert.equal(Math.floor(outfit / LOOKS), 5, 'in the hat she asked for');

    const x0 = a.snap.me.body.slice(0, 3);
    for (let n = 1; n <= 20; n++) {
      a.ws.send(JSON.stringify({ t: 'cmd', s: n, m: n < 10 ? 0 : 1.5, r: 0, j: 0, a: 0 }));
      await new Promise((r) => setTimeout(r, 33));
    }
    await until(() => a.snap.me.ack === 20, 'the acknowledgement');
    assert.ok(Math.hypot(a.snap.me.body[0] - x0[0], a.snap.me.body[2] - x0[2]) > 0.3);

    b.ws.close();
    await until(() => a.snap.phase === 'waiting', 'the match to pause');
    a.ws.close();
    await until(() => s.rooms.size === 0, 'the room to close');
  } finally { await s.close(); }
});

test('a ninth player is turned away', async () => {
  const s = await startServer({ port: 0 });
  try {
    const all = Array.from({ length: 8 }, (_, i) => connect(s.port, `room=X&name=n${i}`));
    await until(() => all.every((c) => c.snap), 'eight players');
    const extra = connect(s.port, 'room=X&name=late');
    await until(() => extra.refused, 'a refusal');
  } finally { await s.close(); }
});

test('files are served, and nothing outside the public folder', async () => {
  const s = await startServer({ port: 0 });
  // raw request: fetch() would tidy the path before sending it
  const get = (path) => new Promise((ok, no) => {
    http.get({ port: s.port, host: '127.0.0.1', path }, (r) => { r.resume(); ok(r.statusCode); }).on('error', no);
  });
  try {
    assert.equal(await get('/shared/config.js'), 200);
    assert.equal(await get('/vendor/three/three.module.js'), 200);
    for (const p of ['/../package.json', '/%2e%2e/package.json', '/vendor/three/../package.json', '/..%2fserver/index.js', '/%', '/nope']) {
      assert.equal(await get(p), 404, p);
    }
  } finally { await s.close(); }
});

test('files arrive compressed, and only once', async () => {
  const s = await startServer({ port: 0 });
  const get = (headers) => new Promise((ok, no) => {
    http.get({ port: s.port, host: '127.0.0.1', path: '/vendor/three/three.core.js', headers }, (r) => {
      let size = 0;
      r.on('data', (d) => { size += d.length; });
      r.on('end', () => ok({ status: r.statusCode, size, headers: r.headers }));
    }).on('error', no);
  });
  try {
    const plain = await get({}), small = await get({ 'accept-encoding': 'gzip, br' });
    assert.equal(small.headers['content-encoding'], 'gzip');
    assert.ok(small.size < plain.size / 3);
    assert.equal(plain.headers['content-encoding'], undefined);
    for (const tag of [small.headers.etag, `W/${small.headers.etag}`]) {
      const again = await get({ 'if-none-match': tag });
      assert.equal(again.status, 304);
      assert.equal(again.size, 0);
    }
  } finally { await s.close(); }
});

test('a player whose connection died is removed', async () => {
  const s = await startServer({ port: 0, heartbeat: 60 });
  try {
    const a = connect(s.port, 'room=D&name=a'), b = connect(s.port, 'room=D&name=b');
    await until(() => a.snap?.table.length === 2, 'both players');
    b.ws.pong = () => {}; // b stops answering, as if its network had gone
    b.ws._receiver.removeAllListeners('ping');
    await until(() => a.snap.table.length === 1, 'the dead player to go');
    assert.equal(a.ws.readyState, WebSocket.OPEN);
  } finally { await s.close(); }
});

test('players are told when the server restarts', async () => {
  const s = await startServer({ port: 0 });
  const a = connect(s.port, 'room=R&name=a');
  await until(() => a.snap, 'a snapshot');
  await s.close('Restarting.');
  await until(() => a.refused === 'Restarting.', 'the notice');
});

test('the number of rooms is limited', async () => {
  const s = await startServer({ port: 0, maxRooms: 1 });
  try {
    const a = connect(s.port, 'room=ONE&name=a');
    await until(() => a.snap, 'the first room');
    const b = connect(s.port, 'room=TWO&name=b');
    await until(() => b.refused, 'a refusal');
  } finally { await s.close(); }
});
