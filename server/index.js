// Serves the game's files and runs the rooms people play in.
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { DT } from '../public/shared/config.js';
import { Room } from '../public/shared/room.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const THREE = path.join(ROOT, 'node_modules', 'three', 'build');
const MAX_ROOMS = 100;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml',
};

export function startServer({ port = 3000, host } = {}) {
  const rooms = new Map();
  let nextPlayer = 1;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://localhost');
      if (url.pathname === '/api/status') {
        res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
        res.end(JSON.stringify({ game: 'stool-pigeon', rooms: rooms.size }));
        return;
      }
      let name = decodeURIComponent(url.pathname);
      if (name.endsWith('/')) name += 'index.html';
      const [base, rel] = name.startsWith('/vendor/three/') ? [THREE, name.slice(14)] : [PUBLIC, name.slice(1)];
      const file = path.resolve(base, rel);
      if (!file.startsWith(base + path.sep) || !(await stat(file)).isFile()) throw new Error('not found');
      res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      if (req.method === 'HEAD') res.end();
      else createReadStream(file).pipe(res);
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
    }
  });

  const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
  wss.on('connection', (ws, req) => {
    const q = new URL(req.url, 'http://localhost').searchParams;
    const code = (q.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8) || 'ROOF';
    const refuse = (why) => { ws.send(JSON.stringify({ t: 'refused', why })); ws.close(); };
    ws.on('error', () => {});

    let room = rooms.get(code);
    if (!room) {
      if (rooms.size >= MAX_ROOMS) return refuse('The server is full. Try again later.');
      rooms.set(code, room = new Room());
    }
    if (room.full) return refuse('That rooftop is full. Try another room code.');

    const id = `p${nextPlayer++}`;
    room.join(id, q.get('name'), (msg) => {
      // someone on a stalled connection skips snapshots instead of piling them up
      if (ws.readyState === ws.OPEN && ws.bufferedAmount < 256 * 1024) ws.send(JSON.stringify(msg));
    });
    ws.on('message', (data) => {
      try { room.receive(id, JSON.parse(data)); } catch { /* not a command */ }
    });
    ws.on('close', () => {
      room.leave(id);
      if (!room.clients.size && rooms.get(code) === room) rooms.delete(code);
    });
  });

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
      close: () => {
        clearInterval(timer);
        for (const ws of wss.clients) ws.terminate();
        return new Promise((done) => server.close(done));
      },
    }));
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { port } = await startServer({ port: Number(process.env.PORT) || 3000 });
  console.log(`Stool Pigeon is on the roof: http://localhost:${port}`);
}
