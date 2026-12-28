// The musket, its balls on their way, and the path that a shot would take.
import * as THREE from 'three';
import * as C from '../shared/config.js';
import { rayWorld } from '../shared/physics.js';
import { ball, merge, mix, part } from './geo.js';

const STEP = C.BALL_SPEED / C.TICK_RATE; // metres in one tick
const LONG = 1.6; // the streak behind a ball
const PARTS = 16; // of the faint line that shows where a shot would go
const FAINT = 0.2; // how much of it can be seen, at most
const along = (from, dir, d) => [from[0] + dir[0] * d, from[1] + dir[1] * d, from[2] + dir[2] * d];

export const MUZZLE = 1.02; // how far the barrel's end is from the origin of this shape, along +z
export function musketShape() {
  const WOOD = 0x7a4526, STEEL = 0x6f7885, DARK = 0x2c2f38, BRASS = 0xd9a441;
  const box = (w, h, d, at, color, rot) => part(new THREE.BoxGeometry(w, h, d, 1, 1, 6), { at, color, rot });
  const tube = (r0, r1, len, at, color) => part(new THREE.CylinderGeometry(r0, r1, len, 10).rotateX(Math.PI / 2), { at, color });
  const grain = (v) => mix(WOOD, 0x5b3019, 0.5 + Math.sin(v.z * 40) * 0.5);
  return merge([
    tube(0.021, 0.027, 1.12, [0, 0.03, 0.46], STEEL), tube(0.03, 0.03, 0.03, [0, 0.03, MUZZLE - 0.02], DARK),
    box(0.046, 0.05, 0.8, [0, -0.005, 0.38], grain),
    box(0.05, 0.075, 0.2, [0, -0.02, -0.08], grain, [-0.3, 0, 0]),
    box(0.056, 0.13, 0.22, [0, -0.075, -0.26], grain, [-0.22, 0, 0]), box(0.06, 0.14, 0.02, [0, -0.1, -0.37], BRASS, [-0.22, 0, 0]),
    ...[0.22, 0.5, 0.76].map((z) => tube(0.037, 0.037, 0.022, [0, 0.018, z], BRASS)),
    tube(0.007, 0.007, 0.72, [0, -0.038, 0.44], DARK), // the ramrod
    box(0.016, 0.075, 0.03, [-0.034, 0.055, -0.03], DARK, [-0.5, 0, 0]), part(ball(6, 5), { at: [-0.034, 0.095, -0.05], scale: 0.017, color: BRASS }), // the hammer
    box(0.014, 0.035, 0.07, [-0.032, 0.03, 0.02], STEEL),
    part(new THREE.TorusGeometry(0.032, 0.006, 5, 12).rotateY(Math.PI / 2), { at: [0, -0.052, -0.01], color: BRASS }),
  ]);
}

export class Shots {
  constructor(scene, fx) {
    this.fx = fx;
    this.flying = [];
    const lead = new THREE.Mesh(ball(12, 9).scale(0.075, 0.075, 0.075), new THREE.MeshBasicMaterial({ color: 0x1d1a20 }));
    const streak = new THREE.CylinderGeometry(0.07, 0.012, 1, 8, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const air = new THREE.MeshBasicMaterial({ color: 0xfff3df, opacity: 0.55, transparent: true, depthWrite: false });
    this.shapes = Array.from({ length: C.MAX_PLAYERS * 2 }, () => {
      const m = new THREE.Group();
      m.add(lead.clone(), new THREE.Mesh(streak, air));
      m.visible = false;
      scene.add(m);
      return m;
    });

    // The path: a ribbon, clear at its edges and at both ends, and a soft spot where it stops.
    const soft = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, toneMapped: false, side: THREE.DoubleSide });
    const geometry = (points, alphas, index) => new THREE.BufferGeometry()
      .setAttribute('position', new THREE.BufferAttribute(new Float32Array(points), 3))
      .setAttribute('color', new THREE.BufferAttribute(new Float32Array(alphas.flatMap((v) => [1, 1, 1, v])), 4))
      .setIndex(index);
    const alphas = [], index = [];
    for (let i = 0; i <= PARTS; i++) {
      const t = i / PARTS;
      alphas.push(0, Math.min(1, t * 5, 0.35 + (1 - t) * 2), 0);
      if (i) for (const k of [i * 3 - 3, i * 3 - 2]) index.push(k, k + 1, k + 3, k + 1, k + 4, k + 3);
    }
    this.line = new THREE.Mesh(geometry(new Array(alphas.length * 3).fill(0), alphas, index), soft());
    const rim = Array.from({ length: 24 }, (_, i) => i / 24 * Math.PI * 2);
    this.spot = new THREE.Mesh(
      geometry([0, 0, 0, ...rim.flatMap((r) => [Math.cos(r), Math.sin(r), 0])], [1, ...rim.map(() => 0)], rim.flatMap((_, i) => [0, i + 1, (i + 1) % 24 + 1])),
      Object.assign(soft(), { depthTest: false }),
    );
    for (const m of [this.line, this.spot]) { m.frustumCulled = m.visible = false; scene.add(m); }
    this.shown = 0; // 0 to 1, as it fades in and out
    this.tip = new THREE.Vector3(); // where it stops, as the camera sees it
    this.tint = new THREE.Color();
  }

  clear() { this.flying = []; this.shown = 0; this.line.visible = this.spot.visible = false; }

  /**
   * shot: { from, dir, tick: when it left on the clock given to update(),
   *   ahead: ticks it had already flown then, n: its number, own, near, begin() }
   */
  fire(shot) {
    this.flying.push({ ahead: 0, n: 0, ...shot, limit: rayWorld(...shot.from, ...shot.dir, C.MUSKET_RANGE) });
  }

  /** The rules have given a shot that is already flying here its number. */
  confirm(n) {
    const b = this.flying.find((q) => q.own && !q.n);
    if (b) b.n = n;
    return !!b;
  }

  /** Shot n has hit a bird at this point. If the picture is behind, it covers the rest in a blink. */
  land(n, at) {
    this.fx.flash(...at, 0.25, 0.6);
    const b = this.flying.find((q) => q.n === n);
    if (!b) return;
    if (b.age === undefined) {
      b.age = b.head = 0;
      b.begin?.();
    }
    b.landed = true;
    b.limit = Math.hypot(at[0] - b.from[0], at[1] - b.from[1], at[2] - b.from[2]);
  }

  /**
   * now: the tick at which the other birds are being shown. lead: how far your own
   * bird is ahead of that. A shot coming at you (`near`) goes by your bird's clock,
   * so that you see it where it can hit you; all others go by the flock's.
   */
  update(dt, now, lead) {
    this.flying = this.flying.filter((b) => {
      if (b.landed) return (b.head += dt * 120) < b.limit;
      const flown = now + (b.near ? lead : 0) - b.tick + b.ahead;
      if (b.age === undefined) {
        if (flown < b.ahead) return true;
        // it starts at the barrel all the same, and makes up for lost time in the first moments
        b.age = 0;
        b.late = flown;
        b.begin?.();
      } else b.age += dt;
      b.head = Math.max(0, flown - b.late * Math.exp(-b.age / 0.1)) * STEP;
      if (b.head < b.limit) return true;
      this.fx.sparks(...along(b.from, b.dir, b.limit));
      this.fx.flash(...along(b.from, b.dir, b.limit), 0.12, 0.5);
      return false;
    });
    this.shapes.forEach((m, i) => {
      const b = this.flying[i];
      m.visible = b?.head > MUZZLE;
      if (!m.visible) return;
      const long = Math.min(LONG, b.head - MUZZLE);
      m.position.set(...along(b.from, b.dir, b.head));
      m.lookAt(...along(b.from, b.dir, b.head + 1));
      m.children[1].scale.z = long;
      m.children[1].position.z = -long;
    });
  }

  /** Hint at where a shot would go: { from, dir, len, hits }, or null for nothing. */
  aim(path, camera, dt) {
    const { line, spot, tip } = this, fresh = this.shown < 0.01;
    this.shown += ((path ? 1 : 0) - this.shown) * Math.min(1, dt * (path ? 7 : 16));
    line.visible = spot.visible = !!path || this.shown > 0.01;
    if (path) {
      // The end glides from one thing to the next. That happens in the camera's view, so turning does not drag it along.
      const end = camera.worldToLocal(new THREE.Vector3(...along(path.from, path.dir, path.len)));
      tip.lerp(end, fresh ? 1 : Math.min(1, dt * 16));
      this.tint.lerp(new THREE.Color(path.hits ? 0xffc24a : 0xffffff), fresh ? 1 : Math.min(1, dt * 12));
      const from = new THREE.Vector3(...path.from), to = camera.localToWorld(tip.clone());
      const at = new THREE.Vector3(), side = new THREE.Vector3(), way = to.clone().sub(from), p = line.geometry.attributes.position;
      for (let i = 0; i <= PARTS; i++) {
        at.lerpVectors(from, to, (i / PARTS) ** 2); // finer near the barrel, where it is large on the screen
        side.subVectors(camera.position, at);
        const wide = Math.max(0.03, side.length() * 0.0045);
        side.cross(way).setLength(wide);
        p.setXYZ(i * 3, at.x - side.x, at.y - side.y, at.z - side.z);
        p.setXYZ(i * 3 + 1, at.x, at.y, at.z);
        p.setXYZ(i * 3 + 2, at.x + side.x, at.y + side.y, at.z + side.z);
      }
      p.needsUpdate = true;
      spot.position.copy(to);
      spot.scale.setScalar(Math.max(0.16, camera.position.distanceTo(to) * 0.02));
      spot.quaternion.copy(camera.quaternion);
    }
    line.material.opacity = FAINT * this.shown;
    spot.material.opacity = FAINT * 1.6 * this.shown;
    for (const m of [line, spot]) m.material.color.copy(this.tint);
  }
}
