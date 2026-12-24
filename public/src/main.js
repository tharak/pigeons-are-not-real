import * as THREE from 'three';
import * as C from '../shared/config.js';
import { Game } from '../shared/game.js';
import { cameraFor, foodNear, muzzleOf, visibleState } from '../shared/physics.js';
import { Sound } from './audio.js';
import { Bird, BirdPainter } from './birds.js';
import { Food } from './food.js';
import { Effects } from './fx.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { host, join, online, practice, waysToMeet } from './net.js';
import { buildRooftop } from './rooftop.js';
import { Predictor, Timeline } from './world.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(`pigeons-are-not-real.${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`pigeons-are-not-real.${k}`, v); } catch { /* private window */ } },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FEATHERS = [[0x97a3b4, 0x2b303b, 0xe8ecf0], [0x6f7a8c, 0x282c36, 0xaab4c2], [0xb98a72, 0x7c3f30, 0xe7cdbd], [0xf6f3ec, 0xffffff], [0x3c404c, 0x23262e, 0x6a6f7d], [0xe8e4dc, 0x8b95a5], [0xcdbda8, 0xf0e6d8]];

// --- the picture ----------------------------------------------------------

const canvas = $('view');
const coarse = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, coarse ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 1200);
const roof = buildRooftop(scene, { shadowSize: coarse ? 1024 : 2048 });
const painter = new BirdPainter(scene);
const crumbs = new Food(scene);
const fx = new Effects(scene);
const sound = new Sound();
const hud = new Hud();

// a ring under your own bird, drawn on your screen only
const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.44, 0.5, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
);
scene.add(ring);

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.fov = w < h ? 74 : 62;
  camera.updateProjectionMatrix();
}
addEventListener('resize', resize);
resize();

// --- one match, or the idle roof behind the menu --------------------------

let match = null;
let paused = false;
const idle = { game: new Game({ seed: 11, npcs: 30 }), line: new Timeline(2.5), birds: new Map(), owed: 0 };

function begin(connect, code = '') {
  end();
  const m = match = { code, conn: null, line: null, snap: null, me: new Predictor(), birds: new Map(), corpses: [], owed: 0, names: new Map(), last: null, cooT: 3 };
  m.conn = connect({
    onSnap: (s) => { if (match === m) receive(m, s); },
    onEnd: (why) => { if (match === m) { end(); menu(why); } },
  });
  m.line = new Timeline(m.conn.delay);
  paused = false;
  hud.clear();
  hud.show(true);
  $('menu').hidden = true;
  $('pause').hidden = true;
  for (const b of document.querySelectorAll('.copy')) b.hidden = !code;
  sound.wake();
  input.start();
}

function end() {
  if (match) match.conn?.close();
  match = null;
  paused = false;
  input.stop();
  hud.show(false);
  $('pause').hidden = true;
}

function menu(message = '') {
  $('menu').hidden = false;
  $('error').textContent = message;
}

function pause() {
  if (!match || paused) return;
  paused = true;
  input.stop();
  $('pause').hidden = false;
  $('pauseNote').textContent = match.conn.pausable ? 'The flock is holding its breath.' : 'The match goes on without you.';
  $('resume').focus();
}

function resume() {
  paused = false;
  $('pause').hidden = true;
  input.start();
}

const input = new Input(canvas, { onPause: pause, onMute: () => { $('mute').setAttribute('aria-pressed', sound.toggle()); } });

function receive(m, snap) {
  m.snap = snap;
  for (const [id, name] of snap.table) m.names.set(id, name);
  m.line.push(snap);
  crumbs.set(snap.food.map(([id, x, z, n]) => ({ id, x, z, n })));
  m.food = snap.food.map(([id, x, z, n]) => ({ id, x, z, n }));
  if (m.me.accept(snap.me, m.food) && snap.me.id) {
    input.yaw = m.me.body.yaw;
    input.pitch = -0.18;
    m.bornT = 2.5;
  }
  for (const e of snap.ev) happen(m, e);
}

function happen(m, e) {
  const you = m.conn.you;
  if (e.e === 'shot') {
    const [x, y, z] = e.from;
    fx.tracer(e.from, e.to);
    if (e.id !== m.me.id) {
      m.birds.get(e.id)?.shoot();
      fx.flash(x, y, z);
      sound.shot({ x, z });
    }
    if (!e.hit) fx.dust(...e.to);
  } else if (e.e === 'kill') {
    const b = m.birds.get(e.id);
    if (b) {
      m.birds.delete(e.id);
      b.dead = 0.001;
      m.corpses.push(b);
      fx.feathers(b.x, b.y, b.z, FEATHERS[b.look] || FEATHERS[0]);
      sound.squawk(b);
      if (!e.victim) sound.scatter(b);
    }
    hud.feed(m.names, e, you);
    if (e.by === you) {
      hud.score(e.points, !!e.victim);
      if (e.victim) sound.win(); else sound.oops();
    }
  } else if (e.e === 'seed') sound.seed();
}

/** Read the controls and run the local bird one tick ahead of the server. */
function playerTick(m) {
  const cmd = paused ? { m: null, r: false, j: false, a: 0, f: false, y: input.yaw, p: input.pitch } : input.take();
  if (!m.me.body || m.snap.phase === 'over') return;
  const b = m.me.body;
  if (cmd.f && b.seeds === 0) sound.empty();
  const out = m.me.step(cmd, m.food);
  m.conn.send({
    s: out.s, m: cmd.m, r: +cmd.r, j: +cmd.j, a: cmd.a, f: +cmd.f, y: cmd.y, p: cmd.p, k: m.line.now,
  });
  if (out.fired) {
    m.birds.get(m.me.id)?.shoot();
    fx.flash(...muzzleOf(b.x, b.y, b.z, b.yaw));
    sound.shot(b);
    m.kick = 1;
  }
  if (out.hopped) sound.hop(b);
  if (b.act && b.actT > (b.act === C.ACT_EAT ? C.EAT_TIME : C.PECK_TIME) - C.DT / 2) for (let i = 0; i < (b.act === C.ACT_EAT ? 4 : 1); i++) setTimeout(() => sound.peck(b), 120 + i * 370);
}

function show(birds, id, look, x, y, z, yaw, state, dt) {
  let b = birds.get(id);
  if (!b) birds.set(id, b = new Bird(id, look));
  b.look = look;
  b.seen = true;
  b.place(x, y, z, yaw, state, dt);
  b.animate(dt);
  return b;
}

function sweep(birds) {
  for (const [id, b] of birds) {
    if (b.seen) b.seen = false;
    else birds.delete(id);
  }
}

// --- each frame -----------------------------------------------------------

let last = performance.now(), clock = 0;

function frame(t) {
  requestAnimationFrame(frame);
  const real = Math.min(1, Math.max(0, (t - last) / 1000)); // what the clock says
  const dt = Math.min(0.1, real); // what we are willing to simulate in one go
  last = t;
  const frozen = paused && match?.conn.pausable;
  if (!frozen) clock += dt;
  painter.begin();
  if (match) matchFrame(match, frozen ? 0 : dt, real);
  else idleFrame(dt);
  painter.end();
  fx.update(frozen ? 0 : dt);
  roof.update(calm ? 0 : clock);
  renderer.render(scene, camera);
}

function matchFrame(m, dt, real) {
  if (m.snap) for (m.owed += dt; m.owed >= C.DT; m.owed -= C.DT) playerTick(m);
  m.conn.update(dt);
  if (!m.snap) return;
  // online, the others keep moving however slowly this device draws
  m.line.advance(m.conn.pausable ? dt : real);

  const me = m.me.body ? m.me.shown(m.owed / C.DT, dt) : null;
  let hideMe = false;
  if (me) {
    const cam = cameraFor(me.x, me.y, me.z, input.yaw, input.pitch);
    hideMe = cam.back < 1.1;
    m.kick = Math.max(0, (m.kick || 0) - dt * 7);
    camera.position.set(cam.x, cam.y + (calm ? 0 : m.kick * 0.03), cam.z);
    camera.lookAt(cam.x + cam.dx, camera.position.y + cam.dy, cam.z + cam.dz);
    m.last = me;
    m.deadYaw = input.yaw;
  } else if (m.last) {
    // circle over the place where it happened
    m.deadYaw = (m.deadYaw || 0) + dt * 0.35;
    const cam = cameraFor(m.last.x, m.last.y + 0.4, m.last.z, m.deadYaw, -0.5);
    camera.position.set(cam.x, cam.y, cam.z);
    camera.lookAt(m.last.x, m.last.y + 0.3, m.last.z);
  }
  sound.ear = { x: camera.position.x, z: camera.position.z, yaw: input.yaw };

  m.line.each((id, look, x, y, z, yaw, state) => {
    if (id === m.me.id && me) return;
    if (m.corpses.some((c) => c.id === id)) return; // the picture lags the news
    painter.draw(show(m.birds, id, look, x, y, z, yaw, state, dt));
  });
  if (me) {
    const look = m.snap.birds.find((b) => b[0] === m.me.id)?.[1] ?? 0;
    const b = show(m.birds, m.me.id, look, me.x, me.y, me.z, me.yaw, me.state, dt);
    if (!hideMe) painter.draw(b);
  }
  sweep(m.birds);
  m.corpses = m.corpses.filter((c) => c.dead < 6);
  for (const c of m.corpses) { c.animate(dt); painter.draw(c); }

  m.bornT = Math.max(0, (m.bornT || 0) - dt);
  ring.visible = !!me && !hideMe;
  if (me) {
    ring.position.set(me.x, me.y + 0.02, me.z);
    ring.scale.setScalar(1 + (m.bornT > 0 ? Math.abs(Math.sin(m.bornT * 5)) * 0.7 : 0));
    ring.material.opacity = m.bornT > 0 ? 0.9 : 0.4;
  }

  m.cooT -= dt;
  if (m.cooT <= 0 && m.birds.size) {
    m.cooT = 0.8 + Math.random() * 2.4;
    const all = [...m.birds.values()];
    sound.coo(all[Math.floor(Math.random() * all.length)]);
  }
  hud.frame({
    snap: m.snap, you: m.conn.you, seeds: m.me.body?.seeds ?? 0, cool: m.me.body?.cool ?? 0,
    nearFood: !!me && !!foodNear(me.x, me.z, m.food),
  });
  const alone = m.snap.phase === 'waiting';
  hud.waiting(!alone ? '' : m.conn.status || 'Waiting for a friend', !alone || m.conn.status ? '' : m.copied ? 'Invite link copied. Paste it to them.' : `They can join with the code ${m.code}`);
}

function idleFrame(dt) {
  const g = idle.game;
  for (idle.owed += dt; idle.owed >= C.DT; idle.owed -= C.DT) {
    g.step();
    g.events = [];
    if (g.tick % 2) continue;
    idle.line.push({ k: g.tick, birds: g.pigeonList.map((p) => [p.id, p.look, p.x, p.y, p.z, p.yaw, visibleState(p)]) });
  }
  idle.line.advance(dt);
  crumbs.set(g.food);
  idle.line.each((id, look, x, y, z, yaw, state) => painter.draw(show(idle.birds, id, look, x, y, z, yaw, state, dt)));
  sweep(idle.birds);
  ring.visible = false;
  const a = 0.55 + (calm ? 0 : Math.sin(clock * 0.05) * 0.3);
  camera.position.set(Math.sin(a) * 15 + 2, 3.1, Math.cos(a) * 12 + 2);
  camera.lookAt(1, 1.9, -6);
}

// --- menu -----------------------------------------------------------------

const typed = () => $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
$('name').value = store.get('name') || '';
$('bots').value = store.get('bots') || '2';
if (coarse) document.body.classList.add('touch');

let way = ''; // how to reach other players, see net.js
const inviteLink = (code) => { const u = new URL(location.href); u.hash = ''; u.search = `?room=${code}`; return u.href; };

/** Works only straight from a click or a key press. */
async function copyInvite(m = match) {
  if (!m?.code) return;
  try { await navigator.clipboard.writeText(inviteLink(m.code)); m.copied = true; } catch { m.copied = false; }
}

function hostGame() {
  store.set('name', $('name').value);
  // letters that cannot be mistaken for one another
  const pick = crypto.getRandomValues(new Uint32Array(6));
  const code = Array.from(pick, (n) => 'ABCDEFGHJKMNPQRSTUVWXYZ'[n % 23]).join('');
  const name = $('name').value || 'Host';
  begin((on) => (way === 'server' ? online : host)({ name, code, ...on }), code);
  copyInvite();
}

function joinGame() {
  const code = typed();
  if (!code) { menu('Type the code your friend gave you, or host a game yourself.'); $('code').focus(); return; }
  store.set('name', $('name').value);
  begin((on) => (way === 'server' ? online : join)({ name: $('name').value, code, ...on }), code);
}

$('practice').addEventListener('click', () => {
  store.set('name', $('name').value);
  store.set('bots', $('bots').value);
  const bots = Math.min(7, Math.max(1, Number($('bots').value) || 2));
  begin((on) => practice({ name: $('name').value || 'You', bots, ...on }));
});
$('host').addEventListener('click', hostGame);
$('onlineForm').addEventListener('submit', (e) => { e.preventDefault(); joinGame(); });
$('resume').addEventListener('click', resume);
$('leave').addEventListener('click', () => { end(); menu(); });
$('mute').addEventListener('click', () => $('mute').setAttribute('aria-pressed', sound.toggle()));
$('menuButton').addEventListener('click', pause);
for (const b of document.querySelectorAll('.copy')) {
  b.addEventListener('click', async () => {
    const label = b.textContent;
    await copyInvite();
    b.textContent = match?.copied ? 'Copied' : `Code: ${match?.code}`;
    setTimeout(() => { b.textContent = label; }, 1500);
  });
}
addEventListener('keydown', (e) => { if (e.code === 'KeyC' && match && !e.ctrlKey && !e.metaKey) copyInvite(); });

waysToMeet().then((w) => {
  way = w;
  $('onlineForm').hidden = !w;
  $('hostNote').hidden = w !== 'direct';
  const wanted = new URLSearchParams(location.search).get('room');
  if (!w || !wanted) return;
  $('code').value = wanted;
  $('code').value = typed();
  document.body.classList.add('invited');
  $('onlineTitle').textContent = 'A friend invited you';
  $('join').textContent = 'Join the game';
});

// a handle for the console and for scripted browser checks
window.pigeonGame = { get match() { return match; }, input };
requestAnimationFrame(frame);
