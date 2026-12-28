// Short-lived things: feathers, sparks, glows and gun smoke.
import * as THREE from 'three';
import { canvasTexture } from './geo.js';

const MAX = 220;
const PUFFS = 22; // in one cloud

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
      r.addColorStop(0, 'rgba(255,250,232,1)');
      r.addColorStop(0.3, 'rgba(255,196,84,.9)');
      r.addColorStop(1, 'rgba(255,96,20,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, 64, 64);
    });
    this.flashes = Array.from({ length: 12 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.visible = false;
      scene.add(s);
      return { s, t: 0 };
    });

    const puff = canvasTexture(128, 128, (g) => {
      // lumps from the back to the front, each with a dark rim against the one behind it
      for (let i = 0; i < 16; i++) {
        const a = i * 2.4, d = Math.sqrt(1 - i / 16) * 36, x = 64 + Math.cos(a) * d, y = 64 + Math.sin(a) * d, r = g.createRadialGradient(x - 3, y - 4, 0, x, y, 24);
        r.addColorStop(0, 'rgba(255,255,255,.62)');
        r.addColorStop(0.62, 'rgba(236,228,228,.4)');
        r.addColorStop(1, 'rgba(176,160,170,0)');
        g.fillStyle = r;
        g.fillRect(0, 0, 128, 128);
      }
    });
    this.nextPuff = 0;
    this.puffs = Array.from({ length: PUFFS * 5 }, () => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, transparent: true, depthWrite: false }));
      s.visible = false;
      scene.add(s);
      return { s, t: 0, life: 0 };
    });
  }

  /** A shot's worth of black powder: a thick cloud in front of the barrel that hangs there and drifts off. */
  smoke([x, y, z], [dx, dy, dz]) {
    for (let i = 0; i < PUFFS; i++) {
      const p = this.puffs[this.nextPuff++ % this.puffs.length], out = i / PUFFS;
      const push = 1 + out * 7;
      Object.assign(p, {
        t: 0, life: 3.6 + Math.random() * 2.8, size: 0.25 + Math.random() * 0.3, grow: 0.7 + Math.random() * 1.5,
        vx: dx * push + (Math.random() - 0.5) * 5, vy: dy * push + Math.random() * 3.2 - 0.6, vz: dz * push + (Math.random() - 0.5) * 5,
      });
      p.s.position.set(x + dx * out * 0.5, y + dy * out * 0.5, z + dz * out * 0.5);
      p.s.material.rotation = Math.random() * 6;
      p.s.material.color.set([0xfff6ea, 0xe6d8d2, 0xc9b9bd][i % 3]);
      p.s.visible = true;
    }
  }

  drift(dt) {
    for (const p of this.puffs) {
      if (!p.s.visible) continue;
      p.t += dt;
      if (p.t >= p.life) { p.s.visible = false; continue; }
      const k = Math.exp(-3.2 * dt), u = p.t / p.life;
      p.vx = p.vx * k + 0.5 * dt; p.vy = p.vy * k + 0.35 * dt; p.vz = p.vz * k - 0.25 * dt; // a light wind
      p.s.position.x += p.vx * dt; p.s.position.y = Math.max(0.2, p.s.position.y + p.vy * dt); p.s.position.z += p.vz * dt;
      p.s.scale.setScalar(p.size + p.grow * (1 - Math.exp(-p.t * 2.2)));
      p.s.material.opacity = Math.min(1, p.t * 14) * 0.9 * (1 - u) ** 1.2;
    }
  }

  clear() { this.bits = []; for (const p of this.puffs) p.s.visible = false; }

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
      this.bit(x, y + 0.03, z, (Math.random() - 0.5) * 4, Math.random() * 3, (Math.random() - 0.5) * 4, i % 3 ? 0xffc868 : 0xfff3d6, 0.5, 0.3, 3);
    }
  }

  flash(x, y, z, time = 0.09, size = 0.9) {
    const f = this.flashes.reduce((a, b) => (a.t < b.t ? a : b));
    f.t = time;
    f.s.position.set(x, y, z);
    f.s.scale.setScalar(size * (1 + Math.random() * 0.4));
    f.s.visible = true;
  }

  update(dt) {
    this.drift(dt);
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
  }
}
