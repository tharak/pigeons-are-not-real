// What the pigeons wear, in the order of HATS in shared/config.js. A hat sits on the crown of the head,
// which is at the origin; the beak points to +z.
import * as THREE from 'three';
import { ball, merge, mix, part } from './geo.js';

const tube = (r0, r1, h, o, n = 16, rows = 1) => part(new THREE.CylinderGeometry(r0, r1, h, n, rows), o);
const box = (w, h, d, o) => part(new THREE.BoxGeometry(w, h, d), o);
const dome = (o, n = 16) => part(new THREE.SphereGeometry(1, n, 8, 0, Math.PI * 2, 0, Math.PI / 2), o);
const ring = (r, thick, o) => part(new THREE.TorusGeometry(r, thick, 6, 20).rotateX(Math.PI / 2), o);
const around = (n, f) => Array.from({ length: n }, (_, i) => f((i / n) * Math.PI * 2, i)).flat();

const SHAPES = [
  () => [ // top hat
    tube(0.165, 0.165, 0.016, { at: [0, 0, 0], color: 0x26222e }, 22),
    tube(0.112, 0.098, 0.2, { at: [0, 0.1, 0], color: 0x2e2937 }, 18),
    tube(0.103, 0.101, 0.045, { at: [0, 0.032, 0], color: 0xd8412f }, 18),
  ],
  () => [ // party hat
    tube(0.004, 0.1, 0.27, { at: [0, 0.125, 0], color: (v) => (Math.floor((v.y + 0.01) / 0.054) % 2 ? 0xffd34d : 0x2fa7c9) }, 14, 20),
    part(ball(8, 6), { at: [0, 0.27, 0], scale: 0.032, color: 0xff5f8a }),
  ],
  () => { // cowboy hat
    const brim = new THREE.CylinderGeometry(0.21, 0.21, 0.014, 28, 1), p = brim.attributes.position;
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + Math.abs(p.getX(i)) ** 2 * 2.6 - Math.abs(p.getZ(i)) ** 2 * 0.7);
    brim.computeVertexNormals();
    return [
      part(brim, { at: [0, 0.005, 0], color: 0x9a6237 }),
      tube(0.075, 0.105, 0.13, { at: [0, 0.07, 0], scale: [0.95, 1, 1.12], color: 0xa86c3d }, 16),
      ...[1, -1].map((s) => part(ball(10, 8), { at: [s * 0.038, 0.135, 0], scale: [0.04, 0.026, 0.082], color: 0xa86c3d })),
      tube(0.106, 0.109, 0.026, { at: [0, 0.028, 0], scale: [0.95, 1, 1.12], color: 0x4a2c1a }, 16),
    ];
  },
  () => [ // bobble hat
    dome({ scale: [0.115, 0.14, 0.122], color: (v) => (v.y > 0.055 && v.y < 0.098 ? 0xf4ede0 : 0x2f8f74) }, 18),
    ring(1, 0.17, { at: [0, 0.008, 0], scale: [0.112, 0.15, 0.119], color: 0xf4ede0 }),
    part(ball(10, 8), { at: [0, 0.155, 0], scale: 0.044, color: 0xf4ede0 }),
  ],
  () => [ // cap
    dome({ scale: [0.112, 0.105, 0.12], color: (v) => (v.z > 0.045 && Math.abs(v.x) < 0.06 ? 0xf4ede0 : 0x3a62c4) }),
    tube(0.105, 0.105, 0.014, { at: [0, 0.006, 0.115], rot: [0.14, 0, 0], scale: [0.95, 1, 1.05], color: 0x2c4a99 }),
    part(ball(6, 5), { at: [0, 0.105, 0], scale: 0.014, color: 0x2c4a99 }),
  ],
  () => [ // crown
    tube(0.112, 0.1, 0.06, { at: [0, 0.028, 0], color: 0xf2b92e }, 20),
    ...around(6, (a) => [
      part(new THREE.ConeGeometry(0.036, 0.085, 4), { at: [Math.sin(a) * 0.1, 0.092, Math.cos(a) * 0.1], rot: [0, a, 0], scale: [1, 1, 0.5], color: 0xf2b92e }),
      part(ball(6, 5), { at: [Math.sin(a) * 0.102, 0.142, Math.cos(a) * 0.102], scale: 0.014, color: 0xfff1b8 }),
      part(ball(6, 5), { at: [Math.sin(a) * 0.109, 0.03, Math.cos(a) * 0.109], scale: 0.016, color: 0xd8412f }),
    ]),
  ],
  () => [ // chef's hat
    tube(0.104, 0.1, 0.11, { at: [0, 0.052, 0], color: 0xf3f0ea }, 18),
    ...around(6, (a) => part(ball(10, 8), { at: [Math.sin(a) * 0.07, 0.15, Math.cos(a) * 0.07], scale: [0.074, 0.062, 0.074], color: 0xfffdf8 })),
    part(ball(10, 8), { at: [0, 0.185, 0], scale: [0.09, 0.055, 0.09], color: 0xfffdf8 }),
  ],
  () => [ // viking helmet
    dome({ scale: [0.115, 0.125, 0.123], color: 0x8f97a6 }),
    ring(1, 0.13, { at: [0, 0.008, 0], scale: [0.113, 0.13, 0.121], color: 0x8a5a2c }),
    box(0.022, 0.014, 0.25, { at: [0, 0.122, 0], scale: [1, 1, 0.45], color: 0x8a5a2c }),
    ...[1, -1].flatMap((s) => [
      tube(0.024, 0.032, 0.09, { at: [s * 0.145, 0.06, 0], rot: [0, 0, s * -1.15], color: 0xf1e6cf }, 8),
      part(new THREE.ConeGeometry(0.024, 0.13, 8), { at: [s * 0.2, 0.135, 0], rot: [0, 0, s * -0.28], color: (v) => mix(0xf1e6cf, 0xb79b72, (v.y - 0.13) * 14) }),
    ]),
  ],
  () => { // tinfoil hat: crumpled, so every face catches the light differently
    const g = new THREE.ConeGeometry(0.135, 0.2, 11, 4).toNonIndexed(), p = g.attributes.position;
    const crumple = (x, y, z) => 1 + Math.sin(x * 91 + y * 57) * Math.cos(z * 83 - y * 41) * 0.13;
    for (let i = 0; i < p.count; i++) { const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)], k = crumple(x, y, z); p.setXYZ(i, x * k, y + (k - 1) * 0.06, z * k); }
    g.computeVertexNormals();
    const shades = [0xdfe6ee, 0xaeb8c6, 0xf6faff, 0xc6cfdb, 0x97a2b3];
    let n = 0;
    return [part(g, { at: [0, 0.088, 0], rot: [-0.08, 0, 0], color: () => shades[Math.floor(n++ / 3) * 7 % 5] })];
  },
];

/** The crown of a pigeon's head, and how far the hat is tipped. */
const CROWN = [0, 0.345, 0.04];
export const hatShapes = () => SHAPES.map((shape) => merge(shape()).rotateX(-0.1).translate(...CROWN));
