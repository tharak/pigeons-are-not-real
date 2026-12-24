// Two ways to reach a Room, with one interface: send(cmd), update(dt), close(),
// and the callbacks onSnap and onEnd.
import { DT } from '../shared/config.js';
import { Room } from '../shared/room.js';

/** A match against computer opponents, run entirely in this page. */
export function practice({ name, bots, onSnap }) {
  const room = new Room({ bots });
  room.join('me', name, (m) => { if (m.t === 'snap') onSnap(m); });
  let owed = 0;
  return {
    you: 'me',
    delay: 2.5, // ticks between a snapshot arriving and being shown
    pausable: true,
    send: (cmd) => room.receive('me', { t: 'cmd', ...cmd }),
    update(dt) {
      for (owed = Math.min(owed + dt, DT * 6); owed >= DT; owed -= DT) room.tick();
    },
    close() {},
  };
}

/** A match with other people, run by server/index.js. */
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
    send: (cmd) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ t: 'cmd', ...cmd })); },
    update() {},
    close() { over = true; ws.close(); },
  };
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.t === 'snap') onSnap(m);
    else if (m.t === 'hello') conn.you = m.you;
    else if (m.t === 'refused') end(m.why);
  };
  ws.onclose = () => end('Lost the connection to the server.');
  ws.onerror = () => end('Could not reach the server.');
  return conn;
}

/** True when this page was served by the game server, so online rooms exist. */
export async function serverHere() {
  try {
    const r = await fetch('api/status');
    return r.ok && (await r.json()).game === 'stool-pigeon';
  } catch { return false; }
}
