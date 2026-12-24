// Short-lived things: feathers, sparks, glows and laser beams.
import * as THREE from 'three';
import { canvasTexture } from './geo.js';

const MAX = 220;
export const BEAM_TIME = 0.45;

export class Effects {
  constructor(scene) {
    const geo = new THREE.PlaneGeometry(0.09, 0.2);
    geo.rotateX(-Math.PI / 2);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), MAX);
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.setColorAt(0, new THREE.Color(1, 1, 1));
    scene.add(this.mesh);
    this.bits = [];
    this.o = new THREE.Object3D();
    this.c = new THREE.Color();

    const glow = canvasTexture(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      r.addColorStop(0, 'rgba(240,252,255,1)');
      r.addColorStop(0.3, 'rgba(95,200,255,.9)');
      r.addColorStop(1, 'rgba(40,110,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
    });
    this.flashes = Array.from({ length: 6 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.visible = false;
      scene.add(s);
      return { s, t: 0 };
    });
    const rod = (r) => new THREE.CylinderGeometry(r, r * 0.6, 1, 10, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    // drawn from the outside in
    const layers = [[0.16, 0x2f8dff, 0.3], [0.09, 0x58ccff, 0.65], [0.042, 0xffffff, 1]].map(([r, color, opacity]) =>
      [rod(r), new THREE.MeshBasicMaterial({ color, opacity, transparent: true, depthWrite: false, toneMapped: false })]);
    this.beams = Array.from({ length: 8 }, () => {
      const m = new THREE.Group();
      m.add(...layers.map(([g, mat], i) => Object.assign(new THREE.Mesh(g, mat), { renderOrder: i + 1 })));
      m.visible = false;
      scene.add(m);
      return { m, t: 0 };
    });
  }

  bit(x, y, z, vx, vy, vz, color, life, size, drag) {
    if (this.bits.length >= MAX) this.bits.shift();
    this.bits.push({ x, y, z, vx, vy, vz, color, life, t: life, size, drag, a: Math.random() * 6, b: Math.random() * 6, spin: (Math.random() - 0.5) * 8 });
  }

  feathers(x, y, z, colors, n = 26) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, s = 1 + Math.random() * 3.2;
      this.bit(x, y + 0.4, z, Math.sin(a) * s, 1.5 + Math.random() * 3.5, Math.cos(a) * s,
        colors[i % colors.length], 2.2 + Math.random() * 1.6, 0.7 + Math.random() * 0.9, 2.6);
    }
  }

  sparks(x, y, z) {
    for (let i = 0; i < 12; i++) {
      this.bit(x, y + 0.03, z, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, i % 3 ? 0x8fe2ff : 0xffffff, 0.5, 0.3, 3);
    }
  }

  flash(x, y, z, time = 0.09, size = 0.9) {
    const f = this.flashes.reduce((a, b) => (a.t < b.t ? a : b));
    f.t = time;
    f.s.position.set(x, y, z);
    f.s.scale.setScalar(size * (1 + Math.random() * 0.4));
    f.s.visible = true;
  }

  /** A laser from mouth(), which is asked again each frame, to a fixed point. */
  beam(mouth, to) {
    const q = this.beams.reduce((m, n) => (m.t < n.t ? m : n));
    Object.assign(q, { t: BEAM_TIME, mouth, to });
    q.m.visible = true;
    this.flash(...to, BEAM_TIME, 0.55);
  }

  update(dt) {
    this.bits = this.bits.filter((p) => (p.t -= dt) > 0);
    const { o, mesh } = this;
    this.bits.forEach((p, i) => {
      const k = Math.exp(-p.drag * dt);
      p.vx *= k; p.vz *= k;
      p.vy = p.vy * k - 3.4 * dt;
      p.x += p.vx * dt; p.z += p.vz * dt;
      p.y = Math.max(0.02, p.y + p.vy * dt);
      if (p.y > 0.03) p.a += p.spin * dt;
      o.position.set(p.x, p.y, p.z);
      o.rotation.set(p.y > 0.03 ? Math.sin(p.a) * 0.9 : 0, p.b + p.a, p.y > 0.03 ? Math.cos(p.a) * 0.7 : 0);
      o.scale.setScalar(p.size * Math.min(1, (p.t / p.life) * 4));
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, this.c.set(p.color));
    });
    mesh.count = this.bits.length;
    mesh.instanceMatrix.needsUpdate = true;
    mesh.instanceColor.needsUpdate = true;
    for (const f of this.flashes) if (f.s.visible && (f.t -= dt) <= 0) f.s.visible = false;
    for (const q of this.beams) {
      if (!q.m.visible) continue;
      q.t -= dt;
      if (q.t <= 0) { q.m.visible = false; continue; }
      const [x, y, z] = q.mouth(), age = BEAM_TIME - q.t;
      const wide = Math.min(1, q.t / 0.16) * (1 + Math.sin(age * 90) * 0.18);
      q.m.position.set(x, y, z);
      q.m.lookAt(...q.to);
      q.m.scale.set(wide, wide, Math.hypot(q.to[0] - x, q.to[1] - y, q.to[2] - z) * Math.min(1, age / 0.05 + 0.2));
    }
  }
}
