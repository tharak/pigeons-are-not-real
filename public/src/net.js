// The ways to reach a Room, all with one interface: send(cmd), update(dt),
// close(), a `status` line to show while waiting, and callbacks onSnap and
// onEnd(why, vacant), where vacant means that nobody hosts with that code now.
//
//   practice()  a match against computer opponents, in this page
//   host()      a match in this page that friends join, browser to browser
//   join()      a friend's match, over that same direct connection
//   online()    a match on server/index.js, when that is what served the page
import { DT, MEETING_POINT, VERSION } from '../shared/config.js';
import { Room } from '../shared/room.js';

export function practice({ name, hat, bots, onSnap }) {
  const room = new Room({ bots });
  room.join('me', name, (m) => { if (m.t === 'snap') onSnap(m); }, hat);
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
    s.src = new URL('vendor/peerjs/peerjs.min.js', document.baseURI);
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

/** Browsers put background tabs to sleep to save power, but not one that holds a lock. Returns how to let go. */
function stayAwake() {
  let release = () => {};
  navigator.locks?.request(`${PREFIX}${Math.random()}`, () => new Promise((r) => { release = r; })).catch(() => {});
  return () => release();
}

// Browsers are slow to notice a broken connection, if they do at all. So both sides
// listen for each other: the host sends snapshots, and friends a sign of life every
// second even from a background tab. All in seconds without a word:
const QUIET = 4; // a friend asks for a new connection
const GIVE_UP = 30; // a friend stops trying
const KEEP_SEAT = 35; // the host gives up a friend's bird and score

export function host({ name, hat, code, onSnap, onEnd }) {
  const room = new Room();
  const seats = new Map(); // one for each friend: { id, link, quiet: seconds since we heard from them }
  const sleep = stayAwake();
  let peer = null, over = false, count = 0, retry = 0;
  const leave = () => peer?.destroy();
  const finish = (why) => {
    if (over) return;
    over = true;
    stop();
    sleep();
    removeEventListener('pagehide', leave);
    for (const s of seats.values()) if (s.link.open) s.link.send({ t: 'refused', why: 'The host ended the game.', vacant: true });
    setTimeout(leave, 400); // let that message out first
    if (why) onEnd(why);
  };
  const me = {
    you: 'host', delay: 2.5, pausable: false, hosting: true, status: 'Opening your rooftop\u2026',
    send: (cmd) => room.receive('host', { t: 'cmd', ...cmd }),
    update() {},
    close: () => finish(),
  };
  room.join('host', name, (m) => { if (m.t === 'snap') onSnap(m); }, hat);
  const free = (key) => { room.leave(seats.get(key).id); seats.delete(key); };
  const stop = everyTick(() => {
    room.tick();
    for (const [key, s] of seats) if ((s.quiet += DT) > KEEP_SEAT) free(key);
    // friends already here do not need the meeting point; new ones do, so keep trying
    if (peer?.disconnected && !peer.destroyed && (retry += DT) > 3) { retry = 0; peer.reconnect(); }
  });

  const welcome = (link) => {
    const { name: called, hat: liked, seat, v } = link.metadata ?? {};
    let broke = false; // rather than being closed by the friend
    const refuse = (why) => { link.send({ t: 'refused', why }); setTimeout(() => link.close(), 400); };
    /** The friend's own seat: a new one, or the one they had on an earlier connection. */
    const sit = () => {
      let s = seats.get(seat);
      if (s?.link === link) return s;
      if (s) {
        const old = s.link;
        s.link = link;
        old.close();
        link.send({ t: 'hello', you: s.id });
        return s;
      }
      if (room.full) { refuse('That rooftop is full.'); return null; }
      seats.set(seat, s = { id: `p${++count}`, link, quiet: 0 });
      room.join(s.id, called, (m) => {
        // someone on a stalled connection skips snapshots instead of piling them up
        if (s.link.open && (s.link.dataChannel?.bufferedAmount ?? 0) < BACKLOG) s.link.send(m);
      }, liked);
      return s;
    };
    link.on('open', () => {
      if (over) return;
      if (v !== VERSION) { refuse('You and the host have different versions of the game. Reload this page and join again. If that does not help, the host has to reload theirs.'); return; }
      sit();
      link.on('data', (m) => {
        const s = sit(); // which they may have lost while their computer was asleep
        if (!s) return;
        s.quiet = 0;
        room.receive(s.id, m);
      });
    });
    link.on('error', () => { broke = true; link.close(); });
    link.on('close', () => { if (!broke && seats.get(seat)?.link === link) free(seat); });
  };

  const open = (Peer, tries) => {
    if (over) return;
    peer = new Peer(PREFIX + code, MEETING_POINT);
    peer.on('open', () => { me.status = ''; });
    peer.on('connection', welcome);
    peer.on('error', (e) => {
      if (!me.status) return; // one guest's trouble, or a blip after we were up and running
      const taken = e.type === 'unavailable-id';
      // after a reload, the meeting point may need a moment to forget the page before it
      if (taken && tries > 1) setTimeout(open, 2000, Peer, tries - 1);
      else finish(taken ? 'Someone is already hosting with that code. Join them, or host again to get another.' : 'Could not open the game to others. Check your connection and try again.');
    });
  };
  loadPeer().then((Peer) => open(Peer, 4)).catch(() => finish('Could not open the game to others. Check your connection and try again.'));
  addEventListener('pagehide', leave);
  return me;
}

export function join({ name, hat, code, onSnap, onEnd }) {
  const seat = Math.random().toString(36).slice(2); // how the host knows us when we come back
  const sleep = stayAwake();
  let peer = null, over = false, asked = 0;
  let link = null; // the connection in use
  let next = null; // the one being made
  let quiet = 0, tried = 0; // seconds since the last snapshot, and since the last attempt to connect
  const leave = () => peer?.destroy();
  const finish = (why, vacant = false) => {
    if (over) return;
    over = true;
    clearTimeout(patience);
    clearInterval(watch);
    sleep();
    removeEventListener('pagehide', leave);
    leave();
    if (why) onEnd(why, vacant);
  };
  const patience = setTimeout(() => finish('Could not get through to the host. Some mobile and office networks block direct connections: try another network, or let someone else host.'), 30000);
  const me = {
    you: null, delay: 4, pausable: false, status: 'Connecting to the host\u2026',
    send: (cmd) => { if (link?.open) link.send({ t: 'cmd', ...cmd }); },
    update() {},
    close: () => finish(),
  };

  const dial = () => {
    tried = 0;
    if (next !== link) next?.close();
    const l = next = peer.connect(PREFIX + code, { reliable: true, serialization: 'json', metadata: { name, hat, seat, v: VERSION } });
    if (!l) return;
    let broke = false;
    l.on('data', (m) => {
      if (over || !m) return;
      link = l;
      if (m.t === 'snap') { quiet = 0; me.status = ''; clearTimeout(patience); onSnap(m); }
      else if (m.t === 'hello') me.you = m.you;
      else if (m.t === 'refused') finish(String(m.why), !!m.vacant);
    });
    l.on('error', () => { broke = true; l.close(); });
    // the host closes the old connection once a new one is there, which is no reason to go
    l.on('close', () => { if (l === link && l === next && !broke) finish('The host left the game.', true); });
  };
  // Counted here and not by the clock, so that a computer that was asleep gets its tries too.
  const watch = setInterval(() => {
    tried++;
    if (!link) { if (next && tried > 12) dial(); return; } // the first attempt can get stuck
    if (link.open) link.send({ t: 'here' });
    if (++quiet < QUIET) return;
    me.status = 'No word from the host. Trying again\u2026';
    if (quiet > GIVE_UP) finish('Lost the connection to the host.', true);
    else if (tried < 6) return;
    else if (peer.disconnected) { tried = 0; peer.reconnect(); } else dial();
  }, 1000);

  loadPeer().then((Peer) => {
    if (over) return;
    peer = new Peer(MEETING_POINT);
    peer.on('open', () => { if (!link || quiet >= QUIET) dial(); });
    peer.on('error', (e) => {
      if (link) return; // the match itself does not need the meeting point
      if (e.type !== 'peer-unavailable') finish('Could not connect. Check your connection and try again.');
      else if (++asked < 2) dial(); // the host may have been out of touch for a moment
      else finish('Nobody is hosting that game right now.', true);
    });
  }).catch(() => finish('Could not connect. Check your connection and try again.'));
  addEventListener('pagehide', leave);
  return me;
}

// --- through the game server ----------------------------------------------

export function online({ name, hat, code, onSnap, onEnd }) {
  const url = new URL('ws', location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  url.search = new URLSearchParams({ room: code, name, hat });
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
