// Laser bolts on their way, and the path a charging laser would take.
import * as THREE from 'three';
import * as C from '../shared/config.js';
import { rayWorld } from '../shared/physics.js';

const STEP = C.BOLT_SPEED / C.TICK_RATE; // metres in one tick
const LONG = 1.7;
const PARTS = 16; // of the faint line that shows where a shot would go
const FAINT = 0.2; // how much of it can be seen, at most
const along = (from, dir, d) => [from[0] + dir[0] * d, from[1] + dir[1] * d, from[2] + dir[2] * d];

export class Laser {
  constructor(scene, fx) {
    this.fx = fx;
    this.flying = [];
    const glow = (color, opacity) => new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false });
    const rod = (r) => new THREE.CylinderGeometry(r, r * 0.3, 1, 10, 1).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    // drawn from the outside in
    const layers = [[0.2, 0x2f8dff, 0.32], [0.115, 0x58ccff, 0.7], [0.055, 0xffffff, 1]].map(([r, color, opacity]) => [rod(r), glow(color, opacity)]);
    this.shapes = Array.from({ length: C.MAX_PLAYERS * 2 }, () => {
      const m = new THREE.Group();
      m.add(...layers.map(([g, mat], i) => Object.assign(new THREE.Mesh(g, mat), { renderOrder: i + 1 })));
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
   * bolt: { from, dir, range, tick: when it left on the clock given to update(),
   *   ahead: ticks it had already flown then, n: its number, own, near, begin() }
   */
  fire(bolt) {
    this.flying.push({ ahead: 0, n: 0, ...bolt, limit: rayWorld(...bolt.from, ...bolt.dir, bolt.range) });
  }

  /** The rules have given a bolt that is already flying here its number. */
  confirm(n) {
    const b = this.flying.find((q) => q.own && !q.n);
    if (b) b.n = n;
    return !!b;
  }

  /** Bolt n has hit a bird at this point. If the picture is behind, it covers the rest in a blink. */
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
   * bird is ahead of that. A bolt coming at you (`near`) goes by your bird's clock,
   * so that you see it where it can hit you; all others go by the flock's.
   */
  update(dt, now, lead) {
    this.flying = this.flying.filter((b) => {
      if (b.landed) return (b.head += dt * 120) < b.limit;
      const flown = now + (b.near ? lead : 0) - b.tick + b.ahead;
      if (b.age === undefined) {
        if (flown < b.ahead) return true;
        // it starts at the beak all the same, and makes up for lost time in the first moments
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
      m.visible = b?.head > 0.05;
      if (!m.visible) return;
      const tail = Math.max(0, b.head - LONG), wide = 1 + Math.sin(b.age * 80) * 0.15;
      m.position.set(...along(b.from, b.dir, tail));
      m.lookAt(...along(b.from, b.dir, b.head + 1));
      m.scale.set(wide, wide, b.head - tail);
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
      this.tint.lerp(new THREE.Color(path.hits ? 0x7fe0ff : 0xffffff), fresh ? 1 : Math.min(1, dt * 12));
      const from = new THREE.Vector3(...path.from), to = camera.localToWorld(tip.clone());
      const at = new THREE.Vector3(), side = new THREE.Vector3(), way = to.clone().sub(from), p = line.geometry.attributes.position;
      for (let i = 0; i <= PARTS; i++) {
        at.lerpVectors(from, to, (i / PARTS) ** 2); // finer near the beak, where it is large on the screen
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
