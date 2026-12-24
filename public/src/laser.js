// Laser bolts on their way, and the path a charging laser would take.
import * as THREE from 'three';
import * as C from '../shared/config.js';
import { rayWorld } from '../shared/physics.js';

const STEP = C.BOLT_SPEED / C.TICK_RATE; // metres in one tick
const LONG = 1.7;
const GAP = 0.8; // between the dots of the path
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

    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), glow(0xffffff, 0.9), Math.ceil(C.RANGE_MAX / GAP) + 1);
    this.dots.frustumCulled = false;
    this.dots.count = 0;
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.17, 0.23, 28), Object.assign(glow(0xffffff, 0.95), { depthTest: false }));
    this.ring.visible = false;
    scene.add(this.dots, this.ring);
    this.o = new THREE.Object3D();
  }

  clear() { this.flying = []; this.aim(null); }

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

  /** Show where a shot would go: { from, dir, len, hits }, or null for nothing. */
  aim(path, camera, clock) {
    this.ring.visible = !!path;
    this.dots.count = 0;
    if (!path) return;
    const { from, dir, len, hits } = path, { o, dots, ring } = this;
    const size = (at) => Math.max(1, camera.position.distanceTo(o.position.set(...at)) / 8);
    for (let d = 0.3 + ((clock * 2.4) % GAP); d < len - 0.15 && dots.count < dots.instanceMatrix.count; d += GAP) {
      o.scale.setScalar(size(along(from, dir, d)));
      o.updateMatrix();
      dots.setMatrixAt(dots.count++, o.matrix);
    }
    dots.instanceMatrix.needsUpdate = true;
    const end = along(from, dir, len);
    ring.scale.setScalar(size(end));
    ring.position.set(...end);
    ring.quaternion.copy(camera.quaternion);
    for (const m of [dots, ring]) m.material.color.set(hits ? 0x7fe0ff : 0xffffff);
  }
}
