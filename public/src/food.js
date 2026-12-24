// Piles of crumbs that shrink as they are eaten.
import * as THREE from 'three';
import { makeRng } from '../shared/math.js';
import { merge, part } from './geo.js';

const PER_BITE = 3, MAX = 400;

export class Food {
  constructor(scene) {
    const mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.crumbs = new THREE.InstancedMesh(part(new THREE.BoxGeometry(0.075, 0.05, 0.06), { color: 0xf2c878 }), mat, MAX);
    const slice = new THREE.Shape();
    slice.moveTo(-0.2, -0.22);
    slice.lineTo(0.2, -0.22);
    slice.lineTo(0.2, 0.08);
    slice.absarc(0.12, 0.14, 0.12, -0.4, Math.PI / 2, false);
    slice.absarc(-0.12, 0.14, 0.12, Math.PI / 2, Math.PI + 0.4, false);
    const flat = (s, y, color) => part(new THREE.ExtrudeGeometry(slice, { depth: 0.05, bevelEnabled: false }).rotateX(-Math.PI / 2), { at: [0, y, 0], scale: [s, 1, s], color });
    this.bread = new THREE.InstancedMesh(merge([flat(1, 0, 0xb8743a), flat(0.86, 0.008, 0xf7dca6)]), mat, 16);
    for (const m of [this.crumbs, this.bread]) {
      m.castShadow = m.receiveShadow = true;
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
    }
    this.key = '';
  }

  set(piles) {
    const key = piles.map((f) => `${f.id}:${f.n}`).join();
    if (key === this.key) return;
    this.key = key;
    const o = new THREE.Object3D();
    let n = 0;
    piles.forEach((f, i) => {
      const r = makeRng(f.id * 977);
      for (let k = 0; k < f.n * PER_BITE && n < MAX; k++) {
        const a = r() * Math.PI * 2, d = 0.12 + r() ** 0.8 * 0.95;
        o.position.set(f.x + Math.sin(a) * d, 0.03, f.z + Math.cos(a) * d);
        o.rotation.set(r(), r() * 6, r());
        o.scale.setScalar(0.7 + r() * 0.9);
        o.updateMatrix();
        this.crumbs.setMatrixAt(n++, o.matrix);
      }
      o.position.set(f.x, 0.01, f.z);
      o.rotation.set(0, r() * 6, 0);
      o.scale.setScalar(0.55 + Math.min(1, f.n / 12) * 0.6);
      o.updateMatrix();
      this.bread.setMatrixAt(i, o.matrix);
    });
    this.crumbs.count = n;
    this.bread.count = piles.length;
    this.crumbs.instanceMatrix.needsUpdate = this.bread.instanceMatrix.needsUpdate = true;
  }
}
