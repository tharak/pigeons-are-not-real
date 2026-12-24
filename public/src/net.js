// The ways to reach a Room, all with one interface: send(cmd), update(dt),
// close(), a `status` line to show while waiting, and callbacks onSnap and onEnd.
//
//   practice()  a match against computer opponents, in this page
//   host()      a match in this page that friends join, browser to browser
//   join()      a friend's match, over that same direct connection
//   online()    a match on server/index.js, when that is what served the page
import { DT, MEETING_POINT } from '../shared/config.js';
import { Room } from '../shared/room.js';

export function practice({ name, bots, onSnap }) {
  const room = new Room({ bots });
  room.join('me', name, (m) => { if (m.t === 'snap') onSnap(m); });
  let owed = 0;
  return {
    you: 'me',
    delay: 2.5, // ticks between a snapshot arriving and being shown
    pausable: true,
    status: '',
    send: (cmd) => room.receive('me', { t: 'cmd', ...cmd }),
    update(dt) {
      for (owed = Math.min(owed + dt, DT * 6); owed >= DT; owed -= DT) room.tick();
    },
    close() {},
  };
}

// --- browser to browser ---------------------------------------------------

const PREFIX = 'pigeons-are-not-real-'; // the meeting point is shared with other people's apps
const BACKLOG = 256 * 1024;

let library = null;
function loadPeer() {
  library ??= new Promise((done, fail) => {
    const s = document.createElement('script');
    s.src = new URL('../vendor/peerjs/peerjs.min.js', import.meta.url);
    s.onload = () => done(window.Peer);
    s.onerror = () => { library = null; fail(new Error('peerjs did not load')); };
    document.head.append(s);
  });
  return library;
}

/** Calls fn once per tick, also while this tab is in the background, where page timers nearly stop. */
function everyTick(fn) {
  const code = URL.createObjectURL(new Blob([`setInterval(() => postMessage(0), ${1000 * DT / 2})`], { type: 'text/javascript' }));
  const worker = new Worker(code);
  let last = performance.now(), owed = 0;
  worker.onmessage = () => {
    const now = performance.now();
    owed = Math.min(owed + (now - last) / 1000, DT * 8);
    last = now;
    for (; owed >= DT; owed -= DT) fn();
  };
  return () => { worker.terminate(); URL.revokeObjectURL(code); };
}

export function host({ name, code, onSnap, onEnd }) {
  const room = new Room();
  const guests = new Set();
  let peer = null, over = false, count = 0;
  const leave = () => peer?.destroy();
  const finish = (why) => {
    if (over) return;
    over = true;
    stop();
    removeEventListener('pagehide', leave);
    for (const g of guests) if (g.open) g.send({ t: 'refused', why: 'The host ended the game.' });
    setTimeout(leave, 400); // let that message out first
    if (why) onEnd(why);
  };
  const me = {
    you: 'host', delay: 2.5, pausable: false, status: 'Opening your rooftop\u2026',
    send: (cmd) => room.receive('host', { t: 'cmd', ...cmd }),
    update() {},
    close: () => finish(),
  };
  room.join('host', name, (m) => { if (m.t === 'snap') onSnap(m); });
  const stop = everyTick(() => room.tick());

  const welcome = (g) => {
    g.on('open', () => {
      if (over) return;
      if (room.full) {
        g.send({ t: 'refused', why: 'That rooftop is full.' });
        setTimeout(() => g.close(), 400);
        return;
      }
      const id = `p${++count}`;
      guests.add(g);
      room.join(id, g.metadata?.name, (m) => {
        // someone on a stalled connection skips snapshots instead of piling them up
        if (g.open && (g.dataChannel?.bufferedAmount ?? 0) < BACKLOG) g.send(m);
      });
      g.on('data', (m) => room.receive(id, m));
      g.on('close', () => { guests.delete(g); room.leave(id); });
    });
    g.on('error', () => g.close());
  };

  loadPeer().then((Peer) => {
    if (over) return;
    peer = new Peer(PREFIX + code, MEETING_POINT);
    peer.on('open', () => { me.status = ''; });
    peer.on('connection', welcome);
    // friends already here do not need the meeting point; new ones do, so keep trying
    peer.on('disconnected', () => setTimeout(() => { if (!over && !peer.destroyed) peer.reconnect(); }, 3000));
    peer.on('error', (e) => {
      if (!me.status) return; // one guest's trouble, or a blip after we were up and running
      finish(e.type === 'unavailable-id' ? 'That code is already in use. Host again to get another.' : 'Could not open the game to others. Check your connection and try again.');
    });
  }).catch(() => finish('Could not open the game to others. Check your connection and try again.'));
  addEventListener('pagehide', leave);
  return me;
}

export function join({ name, code, onSnap, onEnd }) {
  let peer = null, link = null, over = false;
  const leave = () => peer?.destroy();
  const finish = (why) => {
    if (over) return;
    over = true;
    clearTimeout(patience);
    removeEventListener('pagehide', leave);
    leave();
    if (why) onEnd(why);
  };
  const patience = setTimeout(() => finish('Could not get through to the host. Some mobile and office networks block direct connections: try another network, or let someone else host.'), 25000);
  const me = {
    you: null, delay: 4, pausable: false, status: 'Connecting to the host\u2026',
    send: (cmd) => { if (link?.open) link.send({ t: 'cmd', ...cmd }); },
    update() {},
    close: () => finish(),
  };
  loadPeer().then((Peer) => {
    if (over) return;
    peer = new Peer(MEETING_POINT);
    peer.on('open', () => {
      if (link) return;
      link = peer.connect(PREFIX + code, { reliable: true, serialization: 'json', metadata: { name } });
      link.on('data', (m) => {
        if (over || !m) return;
        if (m.t === 'snap') { me.status = ''; clearTimeout(patience); onSnap(m); }
        else if (m.t === 'hello') me.you = m.you;
        else if (m.t === 'refused') finish(String(m.why));
      });
      link.on('close', () => finish('The host left the game.'));
    });
    peer.on('error', (e) => {
      if (e.type === 'peer-unavailable') finish('Nobody is hosting with that code. Ask your friend for a fresh link.');
      else if (me.status) finish('Could not connect. Check your connection and try again.');
    });
  }).catch(() => finish('Could not connect. Check your connection and try again.'));
  addEventListener('pagehide', leave);
  return me;
}

// --- through the game server ----------------------------------------------

export function online({ name, code, onSnap, onEnd }) {
  const url = new URL('ws', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = new URLSearchParams({ room: code, name });
  const ws = new WebSocket(url);
  let over = false;
  const end = (why) => { if (!over) { over = true; onEnd(why); } };
  const conn = {
    you: null,
    delay: 4,
    pausable: false,
    status: 'Connecting\u2026',
    send: (cmd) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'cmd', ...cmd })); },
    update() {},
    close() { over = true; ws.close(); },
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'snap') { conn.status = ''; onSnap(m); }
    else if (m.t === 'hello') conn.you = m.you;
    else if (m.t === 'refused') end(m.why);
  };
  ws.onclose = () => end('Lost the connection to the server.');
  ws.onerror = () => end('Could not reach the server.');
  return conn;
}

/** How this page can be played with others: 'server', 'direct', or '' if it cannot. */
export async function waysToMeet() {
  try {
    const r = await fetch('api/status');
    if (r.ok && (await r.json()).game === 'pigeons-are-not-real') return 'server';
  } catch { /* a plain website */ }
  // pages embedded in another site, such as a preview, may not open direct connections
  return window.RTCPeerConnection && window.top === window ? 'direct' : '';
}
