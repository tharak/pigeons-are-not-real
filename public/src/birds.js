// The pigeon model, its plumages and its animation. A bird whose look is LOOKS or
// more is a robot, which is how players appear: other parts, stiffer movements.
import * as THREE from 'three';
import * as C from '../shared/config.js';
import { groundAt } from '../shared/physics.js';
import { ball, canvasTexture, merge, mix, part } from './geo.js';
import {
  beaconHalo, litPlate, mouthGlow, mouthHalo, PLATES, robotBeacon, robotBody, robotEyes, robotHead, robotJaw, robotLeg,
} from './robots.js';

const PINK = 0xd9626b;

// back, wing, bars on the wing, tail tip, head, two neck sheens, chest
const LOOKS = [
  { back: 0x97a3b4, wing: 0xaab4c2, bar: 0x2b303b, tip: 0x2f3542, head: 0x56637a, neck: [0x2f8f74, 0x7a4c93], chest: 0x7e7f98 },
  { back: 0x6f7a8c, wing: 0x7d8797, bar: 0x282c36, tip: 0x272b35, head: 0x454f63, neck: [0x2b7d68, 0x6a4284], chest: 0x66677f, check: true },
  { back: 0xb98a72, wing: 0xc9a08a, bar: 0x7c3f30, tip: 0x8a5545, head: 0x8d4d3e, neck: [0x9a5a44, 0x7a3b4a], chest: 0xa8705c },
  { back: 0xf1ede4, wing: 0xf6f3ec, bar: 0xdcd7cd, tip: 0xd5d0c8, head: 0xf4f0e8, neck: [0xe2e5dc, 0xe6dbe4], chest: 0xefeae0 },
  { back: 0x3c404c, wing: 0x454a57, bar: 0x23262e, tip: 0x1f2229, head: 0x33363f, neck: [0x276e5c, 0x593a70], chest: 0x3f414f },
  { back: 0xe8e4dc, wing: 0x8b95a5, bar: 0x343944, tip: 0x3a3f4b, head: 0x4c576b, neck: [0xe7e2da, 0xe7e2da], chest: 0xece7de },
  { back: 0xcdbda8, wing: 0xd9cbb8, bar: 0x8d7a68, tip: 0xa08d7a, head: 0xb49f8a, neck: [0xa4b095, 0xb795a4], chest: 0xc4ad9b },
];

const ringed = (h) => ball(14, h).rotateX(Math.PI / 2); // poles fore and aft, so stripes follow the rings

function bodyOf(k) {
  const wing = (side) => part(ringed(30), {
    at: [side * 0.175, 0.045, -0.09], rot: [-0.16, side * 0.09, side * -0.14], scale: [0.055, 0.155, 0.37],
    color: (v) => {
      if (v.z < -0.36) return k.bar;
      if (k.check && v.y < 0.13 && v.z < 0.12) return Math.sin(v.z * 62) * Math.sin(v.y * 62) > 0 ? k.bar : k.wing;
      const s = v.z + (v.y - 0.04) * 0.5;
      return (s < -0.13 && s > -0.185) || (s < -0.235 && s > -0.29) ? k.bar : k.wing;
    },
  });
  const tail = new THREE.BoxGeometry(0.17, 0.028, 0.36, 4, 1, 8);
  const p = tail.attributes.position;
  for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1.05 - p.getZ(i) * 1.1));
  return merge([
    part(ringed(18), { rot: [-0.22, 0, 0], scale: [0.205, 0.2, 0.37], color: (v) => mix(k.chest, k.back, (0.2 - v.z) * 3) }),
    part(ball(), { at: [0, 0.05, 0.15], scale: [0.185, 0.19, 0.2], color: (v) => mix(k.chest, k.neck[1], (v.y - 0.08) * 6) }),
    part(tail, { at: [0, -0.1, -0.46], rot: [-0.34, 0, 0], color: (v) => (v.z < -0.53 && v.z > -0.61 ? k.tip : v.z <= -0.61 ? mix(k.tip, k.back, 0.3) : k.back) }),
    part(ball(12, 10), { at: [0, -0.035, -0.27], rot: [-0.3, 0, 0], scale: [0.125, 0.1, 0.23], color: k.back }),
    wing(1), wing(-1),
    part(ball(8, 6), { at: [0.085, -0.15, -0.01], scale: [0.065, 0.09, 0.075], color: k.chest }),
    part(ball(8, 6), { at: [-0.085, -0.15, -0.01], scale: [0.065, 0.09, 0.075], color: k.chest }),
  ]);
}

function headOf(k) {
  const sheen = (v) => mix(k.neck[1], k.neck[0], 0.5 + Math.sin(v.y * 22 + v.x * 14) * 0.6);
  const eye = (s) => [
    part(ball(8, 8), { at: [s * 0.082, 0.292, 0.085], scale: 0.03, color: 0xf08a1d }),
    part(ball(8, 8), { at: [s * 0.1, 0.293, 0.09], scale: 0.017, color: 0x0c0c10 }),
  ];
  return merge([
    part(new THREE.CylinderGeometry(0.078, 0.15, 0.3, 14, 8), {
      at: [0, 0.09, -0.015], rot: [0.2, 0, 0], color: (v) => (v.y > 0.18 ? mix(sheen(v), k.head, (v.y - 0.18) * 20) : sheen(v)),
    }),
    part(ball(14, 12), { at: [0, 0.275, 0.05], scale: [0.095, 0.095, 0.112], color: k.head }),
    part(new THREE.ConeGeometry(0.028, 0.12, 8), { at: [0, 0.252, 0.195], rot: [Math.PI / 2 + 0.22, 0, 0], color: 0x4a4247 }),
    part(ball(8, 6), { at: [0, 0.28, 0.152], scale: [0.026, 0.02, 0.028], color: 0xf3ede6 }),
    ...eye(1), ...eye(-1),
  ]);
}

function openWingOf(k, side) {
  const s = new THREE.Shape();
  s.moveTo(0, 0.13);
  s.quadraticCurveTo(0.35, 0.26, 0.6, 0.12);
  s.lineTo(0.95, -0.12);
  for (const [x, y] of [[0.84, -0.13], [0.86, -0.21], [0.72, -0.18], [0.72, -0.27], [0.56, -0.21], [0.5, -0.3], [0.34, -0.24], [0.2, -0.32], [0, -0.26]]) s.lineTo(x, y);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false, steps: 1, curveSegments: 6 });
  g.rotateX(Math.PI / 2); // shape y becomes z
  if (side < 0) g.scale(-1, 1, 1);
  g.computeVertexNormals();
  return part(g, { color: (v) => (Math.abs(v.x) > 0.62 || v.z < -0.2 ? k.bar : k.wing) });
}

const legGeo = () => merge([
  part(new THREE.CylinderGeometry(0.016, 0.014, 0.2, 6), { at: [0, -0.13, 0], color: PINK }),
  ...[-0.5, 0, 0.5].map((a) => part(new THREE.BoxGeometry(0.02, 0.018, 0.13), {
    at: [Math.sin(a) * 0.06, -0.232, Math.cos(a) * 0.06], rot: [0, a, 0], color: PINK,
  })),
  part(new THREE.BoxGeometry(0.018, 0.018, 0.08), { at: [0, -0.232, -0.04], color: PINK }),
]);

const COO_TIME = 1.3;
const bubbleMat = () => new THREE.MeshBasicMaterial({
  alphaTest: 0.5, toneMapped: false, fog: false,
  map: canvasTexture(256, 128, (g) => {
    for (const [color, inset, half, tip] of [['#241b36', 4, 28, 126], ['#fff1da', 12, 17, 112]]) {
      g.fillStyle = color;
      g.beginPath(); g.roundRect(inset, inset, 256 - inset * 2, 100 - inset * 2, 44 - inset); g.fill();
      g.beginPath(); g.moveTo(128 - half, 84); g.lineTo(128, tip); g.lineTo(128 + half, 84); g.fill();
    }
    g.fillStyle = '#241b36';
    g.font = '700 50px Barlow, "Segoe UI", system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('coo-coo', 128, 48, 210);
  }),
});

/** Draws every bird with a few instanced meshes. Call begin(), draw() each bird, end(). */
export class BirdPainter {
  constructor(scene, max = 72) {
    this.max = max;
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0, side: THREE.DoubleSide });
    const metal = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.36, metalness: 0.3, flatShading: true, side: THREE.DoubleSide });
    const light = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
    const halo = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, transparent: true, opacity: 0.38, depthWrite: false });
    const make = (geo, n = max, material = mat) => {
      const m = new THREE.InstancedMesh(geo, material, n);
      m.castShadow = m.receiveShadow = material === mat || material === metal;
      m.frustumCulled = false;
      m.count = 0;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      scene.add(m);
      return m;
    };
    const legs = make(legGeo(), max * 2);
    const some = C.MAX_PLAYERS * 4; // the living and the fallen
    const shared = {
      legs: make(robotLeg(), some * 2, metal), jaw: make(robotJaw(), some, metal), eyes: make(robotEyes(), some, light),
      beacon: make(robotBeacon(), some, light), beaconHalo: make(beaconHalo(), some, halo),
      plate: make(litPlate(), some * PLATES.length, light), glow: make(mouthGlow(), some, light), glowHalo: make(mouthHalo(), some, halo),
    };
    this.looks = [
      ...LOOKS.map((k) => ({
        body: make(bodyOf(k)), head: make(headOf(k)), wingL: make(openWingOf(k, 1)), wingR: make(openWingOf(k, -1)), legs,
      })),
      ...LOOKS.map((k) => ({
        body: make(robotBody(k), some, metal), head: make(robotHead(k), some, metal),
        wingL: make(openWingOf(k, 1), some, metal), wingR: make(openWingOf(k, -1), some, metal), ...shared,
      })),
    ];
    this.bubbles = null; // made at the first coo, when the font is there
    this.makeBubbles = () => make(new THREE.PlaneGeometry(1, 0.5).translate(0, 0.25, 0), max, bubbleMat());
    this.all = [...new Set(this.looks.flatMap((l) => Object.values(l)))];

    const node = (parent, x, y, z) => {
      const o = new THREE.Object3D();
      o.position.set(x, y, z);
      o.rotation.order = 'YXZ';
      parent?.add(o);
      return o;
    };
    // one skeleton, posed again for each bird
    this.root = node(null, 0, 0, 0);
    this.hip = node(this.root, 0, 0.32, 0);
    this.body = node(this.hip, 0, 0.12, 0);
    this.head = node(this.body, 0, 0.12, 0.21);
    this.wingL = node(this.body, 0.13, 0.13, 0.08);
    this.wingR = node(this.body, -0.13, 0.13, 0.08);
    this.tip = node(this.head, 0, 0.555, -0.025);
    this.jaw = node(this.head, 0, 0.242, 0.13);
    this.mouth = node(this.head, 0, 0.245, 0.25);
    this.plates = PLATES.map(([y, z, s]) => { const o = node(this.body, 0, y, z); o.scale.setScalar(s * 1.12); return o; });
    this.bubble = node(null, 0, 0, 0);
    this.legL = node(this.root, 0.085, 0.245, 0);
    this.legR = node(this.root, -0.085, 0.245, 0);
  }

  begin(camera) {
    this.camera = camera;
    for (const m of this.all) m.count = 0;
  }

  end() {
    for (const m of this.all) if (m.count) m.instanceMatrix.needsUpdate = true;
  }

  put(mesh, node) { if (mesh.count < mesh.instanceMatrix.count) mesh.setMatrixAt(mesh.count++, node.matrixWorld); }

  draw(b) {
    const { root, hip, head, wingL, wingR, legL, legR, jaw, mouth, tip } = this;
    const away = Math.hypot(b.x - this.camera.position.x, b.z - this.camera.position.z);
    root.position.set(b.x, b.y + b.lift, b.z);
    root.rotation.set(0, b.yaw, b.roll);
    hip.position.y = 0.32 + b.bobY;
    hip.rotation.set(b.pitch, 0, b.waddle);
    head.position.set(0, 0.12, 0.21 + b.headZ);
    head.rotation.set(b.headPitch, b.headYaw, 0);
    legL.rotation.x = b.legs + b.legTuck;
    legR.rotation.x = -b.legs + b.legTuck;
    wingL.rotation.set(0, b.wingSweep, b.wing);
    wingR.rotation.set(0, -b.wingSweep, -b.wing);
    jaw.rotation.x = 0.08 + b.open * 0.7;
    mouth.scale.setScalar(0.3 + b.power * 0.8);
    tip.scale.setScalar(Math.min(3.2, Math.max(1, away / 7))); // the blink can be seen across the roof
    root.updateMatrixWorld(true);
    const l = this.looks[b.look] || this.looks[0];
    this.put(l.body, this.body);
    this.put(l.head, head);
    this.put(l.legs, legL);
    this.put(l.legs, legR);
    if (b.robot) this.put(l.jaw, jaw);
    if (b.robot && !b.dead) {
      this.put(l.eyes, head);
      if (b.t % 1.3 < 0.65) { this.put(l.beacon, tip); this.put(l.beaconHalo, tip); }
      if (b.power > 0) { this.put(l.glow, mouth); this.put(l.glowHalo, mouth); }
      for (let i = 0; i < Math.ceil(b.power * PLATES.length); i++) this.put(l.plate, this.plates[i]);
    }
    if (b.wingsOut) { this.put(l.wingL, wingL); this.put(l.wingR, wingR); }
    if (b.cooing) this.say(b, away);
  }

  say(b, away) {
    if (!this.bubbles) this.all.push(this.bubbles = this.makeBubbles());
    const { bubble, camera } = this;
    const far = Math.min(2.4, Math.max(0.7, away / 9)); // still readable across the roof
    const pop = Math.min(1, b.coo * 9, (COO_TIME - b.coo) * 9);
    bubble.position.set(b.x, b.y + 1.15, b.z);
    bubble.quaternion.copy(camera.quaternion);
    bubble.scale.setScalar(Math.max(0.01, far * pop));
    bubble.updateMatrixWorld(true);
    this.put(this.bubbles, bubble);
  }
}

/** The animated state of one bird on screen. */
export class Bird {
  constructor(id, look) {
    Object.assign(this, {
      id, look, x: 0, y: 0, z: 0, yaw: 0, state: C.S_IDLE, fresh: true,
      lift: 0, roll: 0, bobY: 0, pitch: 0, waddle: 0, headZ: 0, headPitch: 0, headYaw: 0,
      legs: 0, legTuck: 0, wing: 0, wingSweep: 0, wingsOut: false,
      charge: 0, beamT: 0, beamPitch: 0, power: 0, open: 0, coo: COO_TIME,
      phase: Math.random() * 6, t: Math.random() * 10, actT: 0, glance: 0, glanceT: Math.random() * 2, speed: 0, climb: 0, dead: 0,
    });
  }

  get robot() { return this.look >= C.LOOKS; }

  place(x, y, z, yaw, state, dt) {
    if (this.fresh) { this.fresh = false; this.x = x; this.z = z; }
    const moved = Math.hypot(x - this.x, z - this.z);
    if (dt > 0) this.speed += (Math.min(moved / dt, 12) - this.speed) * Math.min(1, dt * 14);
    this.phase += Math.min(moved, 1) * (state === C.S_RUN ? 4.4 : 6);
    if (dt > 0) this.climb += ((y - this.y) / dt - this.climb) * Math.min(1, dt * 25);
    Object.assign(this, { x, y, z, yaw });
    if (state !== this.state) { this.state = state; this.actT = 0; }
  }

  /** Breathe light, up or down at an angle. */
  shoot(pitch = 0) { this.beamT = 0.6; this.beamPitch = pitch; }

  /** Say coo-coo in a moment. */
  call(delay) { this.coo = -delay; }

  get cooing() { return this.coo > 0 && this.coo < COO_TIME && !this.dead; }

  animate(dt) {
    this.t += dt;
    this.actT += dt;
    this.beamT = Math.max(0, this.beamT - dt);
    this.coo = Math.min(COO_TIME, this.coo + dt);
    this.power = this.beamT > 0 ? Math.min(1, this.beamT / 0.3) : this.charge;
    const s = this.state;
    const ease = (key, to, rate = 18) => { this[key] += (to - this[key]) * Math.min(1, dt * rate); };

    if (this.dead) {
      // over on its back, legs in the air
      this.dead += dt;
      ease('roll', Math.PI * 0.97, 9);
      ease('lift', 0.62, 9);
      ease('pitch', 0, 9);
      ease('headPitch', -0.5, 6);
      this.y = Math.max(groundAt(this.x, this.z, this.y), this.y - dt * 7);
      this.legs = Math.sin(this.t * 24) * 0.35 * Math.max(0, 1 - this.dead);
      ease('legTuck', 0);
      this.wingsOut = false;
      if (this.dead > 5) this.lift -= (this.dead - 5) * 0.9;
      return;
    }

    const gait = Math.min(1, this.speed / 1.6);
    const running = s === C.S_RUN;
    this.legs = Math.sin(this.phase) * (running ? 0.85 : 0.6) * gait;
    this.waddle = Math.sin(this.phase) * 0.07 * gait;
    this.bobY = Math.abs(Math.cos(this.phase)) * 0.02 * gait;

    // the pigeon strut: the head hangs back, then snaps forward, once per step
    const u = ((this.phase / Math.PI) % 1 + 1) % 1;
    const strut = u < 0.65 ? 1 - (u / 0.65) * 2 : -1 + ((u - 0.65) / 0.35) * 2;

    let pitch = running ? 0.2 : 0, headPitch = 0, headZ = strut * 0.065 * gait, wings = false, tuck = 0;
    if (s === C.S_PECK || s === C.S_EAT) {
      const beat = s === C.S_PECK ? C.PECK_TIME : C.EAT_TIME / 4;
      const w = Math.sin(((this.actT % beat) / beat) * Math.PI);
      const low = s === C.S_EAT ? 0.72 : 0;
      pitch = 0.95 * (low + (1 - low) * w);
      headPitch = 0.6 * (low + (1 - low) * w);
      headZ = 0.05 * w;
    }
    if (s === C.S_AIR || s === C.S_FLY) {
      wings = true;
      tuck = s === C.S_FLY ? 1.2 : 0.5;
      const rate = s === C.S_FLY ? 17 : 30;
      // a hop is beaten up and glided down, so a second one in the air shows
      const beat = s === C.S_FLY ? 1 : Math.max(0.2, Math.min(1, this.climb / 2.5));
      this.wing = 0.15 + Math.sin(this.t * rate) * 0.75 * beat + (1 - beat) * 0.35;
      this.wingSweep = 0.12;
      pitch = s === C.S_FLY ? 0.12 : -0.12;
    }
    if (this.robot) {
      // no sway, legs that click from step to step, a head that is either out or in
      this.waddle = 0;
      this.legs = Math.round(this.legs * 3) / 3;
      headZ = (u < 0.65 ? 0.05 : -0.05) * gait;
    }
    if (this.cooing && pitch === 0) { // a bow for each syllable
      headPitch = 0.45 * Math.abs(Math.sin((this.coo / COO_TIME) * Math.PI * 2));
      pitch = headPitch * 0.3;
    }
    const laser = this.beamT > 0 || this.charge > 0;
    if (this.beamT > 0) {
      pitch = 0;
      headPitch = -this.beamPitch;
      headZ = 0.05;
    } else if (this.charge > 0) { // rear up and draw breath
      pitch = -0.3 * this.charge;
      headPitch = 0.2 * this.charge;
      headZ = -0.05 * this.charge;
    }
    ease('open', this.beamT > 0 ? 1 : this.charge * 0.5, 30);

    this.glanceT -= dt;
    if (this.glanceT <= 0) {
      this.glanceT = 0.4 + Math.random() * 2.2;
      this.glance = (Math.random() - 0.5) * 2;
    }
    ease('pitch', pitch, 24);
    ease('headPitch', headPitch, 24);
    // pigeons glance about; robots pan from side to side like a security camera
    const gaze = this.robot ? Math.min(1, Math.max(-1, Math.sin(this.t * 1.1) * 1.5)) : this.glance;
    ease('headYaw', laser || gait > 0.3 || pitch > 0.3 ? 0 : gaze, 22);
    ease('legTuck', tuck, 14);
    this.headZ = headZ;
    this.wingsOut = wings;
    this.lift = 0;
    this.roll = 0;
  }
}
