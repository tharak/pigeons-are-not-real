// Serves the game's files and runs the rooms people play in.
import { readFile, stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import { WebSocketServer } from 'ws';
import { DT } from '../public/shared/config.js';
import { Room } from '../public/shared/room.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const THREE = path.join(ROOT, 'node_modules', 'three', 'build');
const gzip = promisify(zlib.gzip);
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

/** Files are kept in memory, already compressed, until they change on disk. */
const files = new Map();
async function load(file) {
  const { mtimeMs, size } = await stat(file);
  const tag = `"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
  const known = files.get(file);
  if (known?.tag === tag) return known;
  const raw = await readFile(file); // throws for a directory
  const entry = { tag, raw, zip: TYPES[path.extname(file)] && !file.endsWith('.png') ? await gzip(raw) : null };
  files.set(file, entry);
  return entry;
}

export function startServer({ port = 3000, host, maxRooms = 100, heartbeat = 20000 } = {}) {
  const rooms = new Map();
  let nextPlayer = 1;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/status') {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ game: 'pigeons-are-not-real', rooms: rooms.size }));
        return;
      }
      let name = decodeURIComponent(url.pathname);
      if (name.endsWith('/')) name += 'index.html';
      const [base, rel] = name.startsWith('/vendor/three/') ? [THREE, name.slice(14)] : [PUBLIC, name.slice(1)];
      const file = path.resolve(base, rel);
      if (!file.startsWith(base + path.sep)) throw new Error('not found');
      const { tag, raw, zip } = await load(file);
      // browsers keep their copy, and ask each time whether it is still the current one
      const headers = { etag: tag, 'cache-control': 'no-cache', vary: 'accept-encoding' };
      // a proxy that recompresses the answer marks the tag as weak: W/"..."
      if ((req.headers['if-none-match'] || '').includes(tag)) { res.writeHead(304, headers); res.end(); return; }
      const small = zip && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      if (small) headers['content-encoding'] = 'gzip';
      const body = small ? zip : raw;
      res.writeHead(200, { ...headers, 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'content-length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
    }
  });

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: 1024,
    // One snapshot is much like the last, so compressing them as a stream saves most of the traffic.
    perMessageDeflate: { threshold: 256, zlibDeflateOptions: { level: 3, memLevel: 7 }, serverMaxWindowBits: 13 },
  });
  wss.on('connection', (ws, req) => {
    ws.alive = true;
    ws.on('pong', () => { ws.alive = true; });
    const q = new URL(req.url, 'http://localhost').searchParams;
    const code = (q.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ROOF';
    const refuse = (why) => { ws.send(JSON.stringify({ t: 'refused', why })); ws.close(); };
    ws.on('error', () => {});

    let room = rooms.get(code);
    if (!room) {
      if (rooms.size >= maxRooms) return refuse('The server is full. Try again later.');
      rooms.set(code, room = new Room());
    }
    if (room.full) return refuse('That rooftop is full. Try another room code.');

    const id = `p${nextPlayer++}`;
    room.join(id, q.get('name'), (msg) => {
      // someone on a stalled connection skips snapshots instead of piling them up
      if (ws.readyState === ws.OPEN && ws.bufferedAmount < 256 * 1024) ws.send(JSON.stringify(msg));
    }, q.get('hat'));
    ws.on('message', (data) => {
      try { room.receive(id, JSON.parse(data)); } catch { /* not a command */ }
    });
    ws.on('close', () => {
      room.leave(id);
      if (!room.clients.size && rooms.get(code) === room) rooms.delete(code);
    });
  });

  // A phone that lost its signal never says goodbye. Without this its bird would stand there for good.
  const pulse = setInterval(() => {
    for (const ws of wss.clients) {
      if (!ws.alive) { ws.terminate(); continue; }
      ws.alive = false;
      ws.ping();
    }
  }, heartbeat);

  let last = performance.now(), owed = 0;
  const timer = setInterval(() => {
    const now = performance.now();
    owed = Math.min(owed + (now - last) / 1000, DT * 8);
    last = now;
    for (; owed >= DT; owed -= DT) for (const room of rooms.values()) room.tick();
  }, 8);

  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({
      port: server.address().port,
      rooms,
      close: async (why) => {
        clearInterval(timer);
        clearInterval(pulse);
        for (const ws of wss.clients) {
          if (why) { ws.send(JSON.stringify({ t: 'refused', why })); ws.close(1001); }
        }
        if (why) await new Promise((r) => setTimeout(r, 300)); // let the message out
        for (const ws of wss.clients) ws.terminate();
        await new Promise((done) => { server.close(done); server.closeAllConnections(); });
      },
    }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port, close } = await startServer({
    port: Number(process.env.PORT) || 3000,
    maxRooms: Number(process.env.MAX_ROOMS) || undefined,
  });
  console.log(`Pigeons Are Not Real: http://localhost:${port}`);
  for (const signal of ['SIGTERM', 'SIGINT']) {
    process.once(signal, async () => {
      await close('The server is restarting. Join again in a minute.');
      process.exit(0);
    });
  }
}
