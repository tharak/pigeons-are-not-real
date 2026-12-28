import * as THREE from 'three';
import * as C from '../shared/config.js';
import { Game } from '../shared/game.js';
import { FUSES } from '../shared/map.js';
import { dist2d } from '../shared/math.js';
import {
  barrelOf, cameraFor, foodNear, groundAt, outfitOf, rayWorld, touchPigeon, towards, underCrosshair, visibleState,
} from '../shared/physics.js';
import { Sound } from './audio.js';
import { Bird, BirdPainter } from './birds.js';
import { inSight } from './mark.js';
import { Food } from './food.js';
import { Effects } from './fx.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Shots } from './musket.js';
import { host, join, online, practice, waysToMeet } from './net.js';
import { buildRooftop } from './rooftop.js';
import { wardrobe } from './wardrobe.js';
import { Predictor, Timeline } from './world.js';

const $ = (id) => document.getElementById(id);
const store = {
  get(k) { try { return localStorage.getItem(`pigeons-are-not-real.${k}`); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(`pigeons-are-not-real.${k}`, v); } catch { /* private window */ } },
};
/** For this tab only, but it outlives a reload. */
const tab = {
  get hosting() { try { return sessionStorage.getItem('hosting'); } catch { return null; } },
  set hosting(code) { try { sessionStorage.setItem('hosting', code); } catch { /* not allowed here */ } },
};
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const FEATHERS = [[0x97a3b4, 0x2b303b, 0xe8ecf0], [0x6f7a8c, 0x282c36, 0xaab4c2], [0xb98a72, 0x7c3f30, 0xe7cdbd], [0xf6f3ec, 0xffffff], [0x3c404c, 0x23262e, 0x6a6f7d], [0xe8e4dc, 0x8b95a5], [0xcdbda8, 0xf0e6d8]];
const SCRAP = [0xb9c4d0, 0x6c7684, 0x353b47, 0xff7a3c]; // what flies off a robot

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
const shots = new Shots(scene, fx);
const sound = new Sound();
const hud = new Hud();

// a ring on the ground under your own bird, drawn on your screen only
const ring = new THREE.Mesh(
  new THREE.RingGeometry(0.44, 0.5, 40).rotateX(-Math.PI / 2),
  new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false }),
);
scene.add(ring);
// and one where your secret mission is, with an arrow above it that shows through walls
const goal = new THREE.Mesh(new THREE.RingGeometry(0.72, 0.9, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false }));
goal.visible = false;
const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.42, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: 0xffd34d, transparent: true, opacity: 0.95, depthTest: false, fog: false, toneMapped: false }));
arrow.renderOrder = 9;
goal.add(arrow);
scene.add(goal);
/** For each kind of mission, the size of that ring and the height of the arrow. */
const GOALS = { hop: [1.3, 1.5], lap: [2.2, 2.5], stare: [0.7, 1.9], dash: [1.4, 1.3] };

function resize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  zoom(0);
}
/** aim: from 0 to 1. The crosshair stays in the middle, so this changes nothing about what a shot hits. */
function zoom(aim) {
  camera.fov = (innerWidth < innerHeight ? 74 : 62) * (1 - 0.22 * aim);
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
  $('error').textContent = '';
  const m = match = { code, conn: null, line: null, snap: null, me: new Predictor(), birds: new Map(), corpses: [], owed: 0, names: new Map(), last: null, cooT: 3, later: [], shownK: 0, lead: 0 };
  m.conn = connect({
    onSnap: (s) => { if (match === m) receive(m, s); },
    onEnd: (why, vacant) => { if (match === m) { end(); menu(why, vacant ? code : ''); } },
  });
  m.line = new Timeline(m.conn.delay);
  paused = false;
  hud.clear();
  hud.show(true);
  $('menu').hidden = true;
  $('pause').hidden = true;
  for (const b of document.querySelectorAll('.copy')) b.hidden = !code;
  tab.hosting = m.conn.hosting ? code : '';
  if (code) address(code);
  sound.wake();
  input.start();
}

function end() {
  if (match) match.conn?.close();
  match = null;
  paused = false;
  input.stop();
  shots.clear();
  fx.clear();
  zoom(0);
  hud.show(false);
  $('pause').hidden = true;
}

/** The address bar shows the invite link during a match, so copying or reloading that works too. */
function address(code) {
  const u = new URL(location.href);
  if (code) u.searchParams.set('room', code);
  else u.searchParams.delete('room');
  if (u.href !== location.href) history.replaceState(null, '', u);
}

let vacant = ''; // a code that friends have and nobody hosts with

/** Back to the menu. `free`: the code of a game that has lost its host, which anyone may now take over. */
function menu(message = '', free = '', mine = false) {
  vacant = free;
  tab.hosting = '';
  address('');
  document.body.classList.remove('invited');
  $('menu').hidden = false;
  $('onlineTitle').textContent = 'Play with friends';
  $('join').textContent = 'Join';
  $('host').textContent = !free ? 'Host a game' : mine ? 'Host it again' : 'Host it yourself';
  if (free) $('code').value = free;
  $('error').textContent = !free ? message : `${message} ${mine ? 'Host it again' : 'You can host it yourself'}: the same link and code will work.`;
  if (message) $('error').scrollIntoView({ block: 'center' }); // on a phone it can be out of sight
}

function pause() {
  if (!match || paused) return;
  paused = true;
  input.stop();
  $('pause').hidden = false;
  const { pausable, hosting } = match.conn, alone = match.snap?.phase === 'waiting';
  $('pauseTitle').textContent = pausable ? 'Paused' : hosting ? 'You are still hosting' : 'You are still in the game';
  $('pauseNote').textContent = pausable ? 'The flock is holding its breath.'
    : (alone ? `Friends can join with the code ${match.code}. ` : 'Your bird stands still until you are back. ')
      + (hosting ? 'You can use other tabs and apps meanwhile, but keep this tab open: the game runs in it.' : '');
  $('leave').textContent = hosting ? 'End the game for everyone' : 'Leave the game';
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
  // What befalls others is news for when the picture, which runs a little behind, gets there.
  for (const e of snap.ev) {
    if (e.e === 'kill' && e.victim !== m.conn.you) m.later.push({ at: m.shownK, e });
    else happen(m, e);
  }
  m.shownK = snap.k;
}

/** Where everyone but you is on the screen. */
const others = (m) => [...m.birds.values()].filter((b) => b.id !== m.me.id).map((b) => [b.x, b.y, b.z]);

function happen(m, e) {
  const you = m.conn.you;
  if (e.e === 'shot') {
    if (e.id === m.me.id && shots.confirm(e.n)) return; // it left when you pressed the button
    const b = m.birds.get(e.id), me = m.me.body;
    shots.fire({
      ...e, tick: e.k, near: !!me && touchPigeon(e.from, e.dir, C.MUSKET_RANGE, [me.x, me.y, me.z], 1.5) < C.MUSKET_RANGE,
      begin: () => bang(b, e.from, e.dir),
    });
  } else if (e.e === 'kill') {
    const b = m.birds.get(e.id);
    if (b) {
      shots.land(e.n, [b.x, b.y + 0.45, b.z]);
      m.birds.delete(e.id);
      b.robot = !!e.victim; // so it was one of them
      b.dead = 0.001;
      m.corpses.push(b);
      fx.feathers(b.x, b.y, b.z, b.robot ? SCRAP : FEATHERS[b.look] || FEATHERS[0]);
      if (b.robot) fx.flash(b.x, b.y + 0.5, b.z);
      sound.squawk(b);
      if (!e.victim) sound.scatter(b);
    }
    hud.feed(m.names, e, you);
    if (e.by === you) {
      hud.score(e.points, !!e.victim);
      if (e.victim) sound.win(); else sound.oops();
    }
  } else if (e.e === 'seed') sound.seed();
  else if (e.e === 'mission') { hud.mission(e); if (e.done) sound.win(); else sound.oops(); }
  else if (e.e === 'coo') {
    m.cooT = 3;
    const near = [...m.birds.values()].sort((a, b) => dist2d(a.x, a.z, sound.ear.x, sound.ear.z) - dist2d(b.x, b.z, sound.ear.x, sound.ear.z));
    near.forEach((b, i) => {
      const when = Math.random() * 0.6;
      b.call(when);
      if (i < 12) sound.coo(b, { call: true, when }); // the rest would only be mud
    });
  }
}

/** A bird, if it is on the screen, fires its musket. */
function bang(b, from, dir) {
  b?.shoot(Math.asin(dir[1]));
  const end = b ? b.muzzle : from;
  fx.flash(...end, 0.12, 1.7);
  fx.smoke(end, dir);
  sound.bang({ x: from[0], z: from[2] });
}

/** Read the controls and run the local bird one tick ahead of the server. */
function playerTick(m) {
  const cmd = paused ? { m: null, r: false, j: false, a: 0, c: false, h: false, f: false, y: input.yaw, p: input.pitch } : input.take();
  if (!m.me.body || m.snap.phase === 'over') return;
  const b = m.me.body;
  const cool = b.cool, out = m.me.step(cmd, m.food), passed = (t) => cool > t && b.cool <= t;
  if (cmd.f && !out.fired) {
    if (cmd.h) sound.empty();
    else m.tip = { text: 'Hold the right mouse button, or F, to take out your musket.', t: 2.5, low: true };
  }
  if (cmd.h && m.tip?.low) m.tip = null;
  if (passed(2.8) || passed(2.1)) sound.ram();
  if (passed(0.3)) sound.cock();
  m.conn.send({
    s: out.s, m: cmd.m, r: +cmd.r, j: +cmd.j, a: cmd.a, c: +cmd.c, h: +cmd.h, f: +cmd.f, y: cmd.y, p: cmd.p, k: m.line.now,
  });
  if (out.fired) {
    // the same sum as in Game.shoot, so the ball can be on its way before the rules have answered
    const from = barrelOf(b.x, b.y, b.z, b.yaw);
    const dir = towards(from, underCrosshair(cameraFor(b.x, b.y, b.z, cmd.y, cmd.p), others(m)).at);
    shots.fire({ from, dir, tick: m.line.now, own: true });
    bang(m.birds.get(m.me.id), from, dir);
    m.kick = 3;
    if (m.aim?.bird && m.aim.far > C.MUSKET_RANGE) m.tip = { text: `Too far away. A musket reaches ${C.MUSKET_RANGE} m.`, t: 2.5 };
  }
  if (out.hopped) sound.hop(b);
  if (b.act && b.actT > (b.act === C.ACT_EAT ? C.EAT_TIME : C.PECK_TIME) - C.DT / 2) for (let i = 0; i < (b.act === C.ACT_EAT ? 4 : 1); i++) setTimeout(() => sound.peck(b), 120 + i * 370);
}

function show(birds, id, outfit, x, y, z, yaw, state, dt) {
  let b = birds.get(id);
  if (!b) birds.set(id, b = new Bird(id, outfit));
  b.dress(outfit);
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
  painter.begin(camera);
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
  notices(m);
  if (!m.snap) return;
  // online, the others keep moving however slowly this device draws
  m.line.advance(m.conn.pausable ? dt : real);
  while (m.later.length && m.later[0].at <= m.line.now) happen(m, m.later.shift().e);
  const lead = m.me.body ? m.snap.k + m.me.pending.length - m.line.now : 0;
  m.lead += (lead - m.lead) * Math.min(1, dt * 6);

  const me = m.me.body ? m.me.shown(m.owed / C.DT, dt) : null;
  let hideMe = false;
  m.aim = null;
  if (me) {
    const cam = cameraFor(me.x, me.y, me.z, input.yaw, input.pitch);
    const all = others(m), { at, bird } = underCrosshair(cam, all);
    const from = barrelOf(me.x, me.y, me.z, input.yaw), dir = towards(from, at);
    const wall = rayWorld(...from, ...dir, C.MUSKET_RANGE);
    const len = Math.min(wall, ...all.map((p) => touchPigeon(from, dir, wall, p)));
    m.aim = { bird: bird >= 0, far: Math.hypot(at[0] - from[0], at[1] - from[1], at[2] - from[2]), from, dir, len, hits: len < wall };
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

  const body = m.me.body, aiming = !!body?.aim, loaded = !!body && body.cool <= 0 && body.seeds > 0;
  m.zoom = (m.zoom || 0) + ((aiming ? 1 : 0) - (m.zoom || 0)) * Math.min(1, dt * 12);
  zoom(calm ? 0 : m.zoom);
  shots.update(dt, m.line.now, m.lead);
  shots.aim(aiming && loaded ? m.aim : null, camera, dt);

  m.line.each((id, outfit, x, y, z, yaw, state) => {
    if (id === m.me.id && me) return;
    if (m.corpses.some((c) => c.id === id)) return; // the picture lags the news
    painter.draw(show(m.birds, id, outfit, x, y, z, yaw, state, dt));
  });
  if (me) {
    const outfit = m.snap.birds.find((b) => b[0] === m.me.id)?.[1] ?? 0;
    const b = show(m.birds, m.me.id, outfit, me.x, me.y, me.z, me.yaw, me.state, dt);
    if (aiming) b.aimPitch = Math.asin(m.aim.dir[1]);
    if (!hideMe) painter.draw(b);
  }
  sweep(m.birds);
  m.corpses = m.corpses.filter((c) => c.dead < 6);
  for (const c of m.corpses) { c.animate(dt); painter.draw(c); }

  m.bornT = Math.max(0, (m.bornT || 0) - dt);
  ring.visible = !!me && !hideMe;
  if (me) {
    ring.position.set(me.x, groundAt(me.x, me.z, me.y) + 0.02, me.z);
    ring.scale.setScalar(1 + (m.bornT > 0 ? Math.abs(Math.sin(m.bornT * 5)) * 0.7 : 0));
    ring.material.opacity = m.bornT > 0 ? 0.9 : 0.4;
  }

  m.cooT -= dt;
  if (m.cooT <= 0 && m.birds.size) {
    m.cooT = 0.8 + Math.random() * 2.4;
    const all = [...m.birds.values()];
    sound.coo(all[Math.floor(Math.random() * all.length)]);
  }
  const task = me && m.snap.phase !== 'over' ? m.snap.me.mission : null, way = task ? inSight(task, me, input.yaw) : null;
  goal.visible = !!way;
  if (way) {
    const [wide, high] = GOALS[task.k], wall = task.k === 'stare' && FUSES.find((f) => f.x === task.x && f.z === task.z);
    const big = Math.max(1, way.far / 11);
    goal.position.set(task.x, 0.05, task.z);
    if (wall) goal.position.add({ x: Math.sin(wall.yaw) * 0.65, y: 0, z: Math.cos(wall.yaw) * 0.65 });
    goal.rotation.y = clock;
    goal.scale.set(wide, 1, wide);
    arrow.position.y = high + 0.2 * big + (calm ? 0 : Math.sin(clock * 4) * 0.12);
    arrow.scale.set(big / wide, big, big / wide);
  }
  if (m.tip && (m.tip.t -= dt) <= 0) m.tip = null;
  hud.frame({
    snap: m.snap, you: m.conn.you, seeds: body?.seeds ?? 0, cool: body?.cool ?? 0,
    nearFood: !!me && !!foodNear(me.x, me.z, m.food),
    aiming, reach: aiming && loaded && !!m.aim?.hits, tip: m.tip?.text, way,
  });
}

/** The card at the top, for whatever there is to wait for. */
function notices(m) {
  if (m.conn.status) hud.waiting(m.conn.status);
  else if (m.snap?.phase === 'waiting') hud.waiting('Waiting for a friend', m.copied ? 'Invite link copied. Paste it to them.' : `They can join with the code ${m.code}`);
  else hud.waiting('');
}

function idleFrame(dt) {
  const g = idle.game;
  for (idle.owed += dt; idle.owed >= C.DT; idle.owed -= C.DT) {
    g.step();
    g.events = [];
    if (g.tick % 2) continue;
    idle.line.push({ k: g.tick, birds: g.pigeonList.map((p) => [p.id, outfitOf(p), p.x, p.y, p.z, p.yaw, visibleState(p)]) });
  }
  idle.line.advance(dt);
  crumbs.set(g.food);
  idle.line.each((id, outfit, x, y, z, yaw, state) => painter.draw(show(idle.birds, id, outfit, x, y, z, yaw, state, dt)));
  sweep(idle.birds);
  ring.visible = goal.visible = false;
  const a = 0.55 + (calm ? 0 : Math.sin(clock * 0.05) * 0.3);
  camera.position.set(Math.sin(a) * 15 + 2, 3.1, Math.cos(a) * 12 + 2);
  camera.lookAt(1, 1.9, -6);
}

// --- menu -----------------------------------------------------------------

const typed = () => $('code').value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 8);
$('name').value = store.get('name') || '';
$('bots').value = store.get('bots') || '2';
if (coarse) document.body.classList.add('touch');

let hat = Number(store.get('hat') ?? -1);
if (!C.HATS[hat]) hat = -1;
wardrobe($('hats'), hat, (i) => { store.set('hat', hat = i); });

let way = ''; // how to reach other players, see net.js
const inviteLink = (code) => { const u = new URL(location.href); u.hash = ''; u.search = `?room=${code}`; return u.href; };

/** Works only straight from a click or a key press. */
async function copyInvite(m = match) {
  if (!m?.code) return;
  try { await navigator.clipboard.writeText(inviteLink(m.code)); m.copied = true; } catch { m.copied = false; }
}

/** Opens a new game, or one that lost its host, so that the link which friends already have works again. */
function hostGame() {
  store.set('name', $('name').value);
  // letters that cannot be mistaken for one another
  const pick = crypto.getRandomValues(new Uint32Array(6));
  const code = vacant || Array.from(pick, (n) => 'ABCDEFGHJKMNPQRSTUVWXYZ'[n % 23]).join('');
  const name = $('name').value || 'Host';
  begin((on) => (way === 'server' ? online : host)({ name, hat, code, ...on }), code);
  copyInvite();
}

function joinGame() {
  const code = typed();
  if (!code) { menu('Type the code your friend gave you, or host a game yourself.'); $('code').focus(); return; }
  store.set('name', $('name').value);
  begin((on) => (way === 'server' ? online : join)({ name: $('name').value, hat, code, ...on }), code);
}

$('practice').addEventListener('click', () => {
  store.set('name', $('name').value);
  store.set('bots', $('bots').value);
  const bots = Math.min(7, Math.max(1, Number($('bots').value) || 2));
  begin((on) => practice({ name: $('name').value || 'You', hat, bots, ...on }));
});
$('host').addEventListener('click', hostGame);
$('onlineForm').addEventListener('submit', (e) => { e.preventDefault(); joinGame(); });
$('resume').addEventListener('click', resume);
$('leave').addEventListener('click', () => {
  const practising = match.conn.pausable;
  end();
  if (practising) $('menu').hidden = false; // as it was, an invitation included
  else menu();
});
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
  const code = $('code').value = typed();
  if (tab.hosting === code) { menu('This page was reloaded, which closed your game.', code, true); return; }
  document.body.classList.add('invited');
  $('onlineTitle').textContent = 'A friend invited you';
  $('join').textContent = 'Join the game';
  $('host').textContent = 'Or host a new game';
});

// a handle for the console and for scripted browser checks
window.pigeonGame = { get match() { return match; }, input, shots };
requestAnimationFrame(frame);
