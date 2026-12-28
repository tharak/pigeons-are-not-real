// What the roof and the city around it look like. Shapes that stop a pigeon come
// from shared/map.js; anything added here is decoration out of a bird's reach.
import * as THREE from 'three';
import { ROOF_X, ROOF_Z } from '../shared/config.js';
import { CROSSES, FUSES, LAUNDRY, PARAPET_HEIGHT, SOLIDS, TOWER } from '../shared/map.js';
import { makeRng } from '../shared/math.js';
import { canvasTexture, merge, part } from './geo.js';

const rng = makeRng(20);
const rand = (a, b) => a + rng() * (b - a);
const pick = (a) => a[Math.floor(rng() * a.length)];
const box = (w, h, d, o) => part(new THREE.BoxGeometry(w, h, d), o);
const tube = (r0, r1, h, o, n = 12) => part(new THREE.CylinderGeometry(r0, r1, h, n), o);

const HAZE = 0xf0b48c;

export function buildRooftop(scene, { shadowSize = 2048 } = {}) {
  scene.fog = new THREE.Fog(HAZE, 70, 360);
  const spinners = [];

  // --- light: a low sun over the left shoulder of the city
  const sun = new THREE.DirectionalLight(0xffc98f, 3.1);
  sun.position.set(-34, 30, 26);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  Object.assign(sun.shadow.camera, { left: -36, right: 36, top: 30, bottom: -30, near: 5, far: 110 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, new THREE.HemisphereLight(0xb9c4f2, 0xc98f6d, 1.35));

  scene.add(sky());
  scene.add(...city());
  scene.add(...clouds());

  // --- floor
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(ROOF_X * 2, ROOF_Z * 2).rotateX(-Math.PI / 2),
    new THREE.MeshLambertMaterial({ map: floorTexture() }),
  );
  floor.receiveShadow = true;
  scene.add(floor);

  // --- painted, single-colour parts go into one mesh; textured ones apart
  const plain = [], brick = [], glow = [];
  for (const s of SOLIDS) (DRAW[s.kind] || drawBlock)(s, { plain, brick, glow, spinners });
  gutter(plain);
  antennas(plain, glow);
  for (const f of FUSES) fuseBox(f, plain, glow);

  const lit = (geo, mat) => {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = m.receiveShadow = true;
    scene.add(m);
    return m;
  };
  lit(merge(plain), new THREE.MeshLambertMaterial({ vertexColors: true }));
  lit(merge(brick), new THREE.MeshLambertMaterial({ vertexColors: true, map: brickTexture() }));
  scene.add(new THREE.Mesh(merge(glow), new THREE.MeshBasicMaterial({ vertexColors: true })));
  for (const s of spinners) lit(s.geo, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide })).position.set(...s.at);
  const spinning = scene.children.slice(-spinners.length);

  scene.add(sign());
  const sheets = laundry();
  scene.add(...sheets.map((s) => s.mesh));

  return {
    update(t) {
      spinning.forEach((m, i) => { m.rotation.y = t * spinners[i].speed; });
      for (const s of sheets) s.wave(t);
    },
  };
}

// --- things on the roof ---------------------------------------------------

function drawBlock(s, { plain }) {
  plain.push(box(s.hw * 2, s.y1 - s.y0, s.hd * 2, { at: [s.x, (s.y0 + s.y1) / 2, s.z], color: 0x999999 }));
}

/** A box with brick texture; uv follow its real size. */
function brickBox(w, h, d, at, color) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  const faces = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]];
  faces.forEach(([a, b], f) => {
    for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, (uv.getX(i) * a) / 2.4, (uv.getY(i) * b) / 2.4);
  });
  return part(g, { at, color });
}

const DRAW = {
  parapet(s, { plain, brick }) {
    brick.push(brickBox(s.hw * 2, 3, s.hd * 2, [s.x, PARAPET_HEIGHT - 1.62, s.z], 0xd98a6c));
    plain.push(box(s.hw * 2 + 0.24, 0.14, s.hd * 2 + 0.24, { at: [s.x, PARAPET_HEIGHT - 0.06, s.z], color: 0xe9d6bd }));
  },
  hut(s, { plain, brick, glow }) {
    brick.push(brickBox(s.hw * 2, s.y1, s.hd * 2, [s.x, s.y1 / 2, s.z], 0xf0b795));
    const front = s.z + s.hd, side = s.x + s.hw;
    plain.push(
      box(s.hw * 2 + 0.9, 0.35, s.hd * 2 + 0.9, { at: [s.x, s.y1 + 0.17, s.z], color: 0x5d5670 }),
      box(3, 5.2, 0.12, { at: [s.x - 0.6, 2.6, front + 0.03], color: 0x4b4458 }),
      box(2.6, 4.9, 0.14, { at: [s.x - 0.6, 2.45, front + 0.06], color: 0x2f7f79 }),
      box(0.14, 0.5, 0.2, { at: [s.x + 0.4, 2.3, front + 0.16], color: 0xe5b23c }),
      box(3.6, 0.16, 1, { at: [s.x - 0.6, 5.6, front + 0.45], color: 0x5d5670 }),
      box(0.12, 1.9, 2.6, { at: [side + 0.02, 4.1, s.z], color: 0x4b4458 }),
      tube(0.12, 0.12, s.y1, { at: [side + 0.1, s.y1 / 2, s.z - 2.6], color: 0x8a8296 }),
    );
    glow.push(
      box(0.1, 1.6, 2.3, { at: [side + 0.06, 4.1, s.z], color: 0xffd98a }),
      part(new THREE.SphereGeometry(0.2, 10, 8), { at: [s.x - 0.6, 5.38, front + 0.6], color: 0xfff0c2 }),
    );
    plain.push(box(0.14, 1.6, 0.1, { at: [side + 0.09, 4.1, s.z], color: 0x4b4458 }));
  },
  ac(s, { plain, spinners }) {
    const w = s.hw * 2, d = s.hd * 2, h = s.y1;
    plain.push(box(w, h - 0.25, d, { at: [s.x, h / 2 + 0.12, s.z], color: 0xd9d4cc }), box(w - 0.4, 0.3, d - 0.4, { at: [s.x, 0.15, s.z], color: 0x55505f }));
    for (let i = 0; i < 6; i++) {
      plain.push(box(w * 0.8, 0.09, 0.05, { at: [s.x, 0.7 + i * 0.28, s.z + s.hd + 0.02], color: 0x8f8a92 }));
      plain.push(box(0.05, 0.09, d * 0.8, { at: [s.x + s.hw + 0.02, 0.7 + i * 0.28, s.z], color: 0x8f8a92 }));
    }
    plain.push(tube(1.15, 1.15, 0.14, { at: [s.x, h + 0.07, s.z], color: 0x55505f }, 20));
    spinners.push({ at: [s.x, h + 0.18, s.z], speed: 5, geo: merge([0, 1, 2].map((i) => box(2, 0.03, 0.34, { rot: [0.25, (i * Math.PI) / 3, 0], color: 0xa9a4ab }))) });
  },
  chimney(s, { plain, brick }) {
    brick.push(brickBox(s.hw * 2, s.y1, s.hd * 2, [s.x, s.y1 / 2, s.z], 0xc97a5f));
    plain.push(box(s.hw * 2 + 0.4, 0.3, s.hd * 2 + 0.4, { at: [s.x, s.y1, s.z], color: 0xe0c7aa }));
    for (const k of [-0.5, 0.5]) plain.push(tube(0.3, 0.38, 1, { at: [s.x, s.y1 + 0.6, s.z + k * s.hd], color: 0xb0573f }));
  },
  crate(s, { plain }) {
    const w = s.hw * 2;
    plain.push(box(w - 0.08, s.y1 - 0.04, w - 0.08, { at: [s.x, s.y1 / 2, s.z], color: 0xb98a55 }));
    for (const a of [-1, 1]) {
      for (const y of [0.1, s.y1 / 2, s.y1 - 0.1]) {
        plain.push(box(w, 0.18, 0.05, { at: [s.x, y, s.z + a * s.hw], color: 0xd3a469 }), box(0.05, 0.18, w, { at: [s.x + a * s.hw, y, s.z], color: 0xd3a469 }));
      }
      plain.push(box(w, 0.05, 0.2, { at: [s.x, s.y1, s.z + a * 0.6], color: 0xd3a469 }));
    }
  },
  vent(s, { plain, spinners }) {
    plain.push(tube(s.r * 0.55, s.r * 0.7, s.y1 - s.r, { at: [s.x, (s.y1 - s.r) / 2, s.z], color: 0xb8b3b6 }));
    const fins = Array.from({ length: 12 }, (_, i) => {
      const a = (i / 12) * Math.PI * 2;
      return box(0.05, s.r * 1.5, 0.3, { at: [Math.sin(a) * s.r * 0.82, 0, Math.cos(a) * s.r * 0.82], rot: [0, a + 0.7, 0], color: i % 2 ? 0xdedad8 : 0xaaa5aa });
    });
    fins.push(part(new THREE.SphereGeometry(s.r * 0.92, 14, 8), { scale: [1, 0.75, 1], color: 0x847f8a }));
    spinners.push({ at: [s.x, s.y1 - s.r * 0.75, s.z], speed: rand(1.2, 2.6), geo: merge(fins) });
  },
  post(s, { plain }) {
    plain.push(tube(0.1, 0.12, s.y1, { at: [s.x, s.y1 / 2, s.z], color: 0x6d6478 }), box(0.12, 0.12, 1.8, { at: [s.x, s.y1, s.z], color: 0x6d6478 }));
  },
  leg(s, { plain }) {
    plain.push(tube(0.2, 0.24, s.y1, { at: [s.x, s.y1 / 2, s.z], color: 0x7b5743 }), box(0.9, 0.12, 0.9, { at: [s.x, 0.06, s.z], color: 0x6a6472 }));
  },
  tank(s, { plain }) {
    const L = TOWER.leg, h = s.y1 - s.y0;
    // braces start above head height
    for (const [x, z, a] of [[0, -L, 0], [0, L, 0], [-L, 0, 1], [L, 0, 1]]) {
      for (const k of [-1, 1]) {
        plain.push(box(0.1, 0.1, Math.hypot(L * 2, 2.6), {
          at: [s.x + x, 3.3, s.z + z], rot: [k * Math.atan2(2.6, L * 2), a ? 0 : Math.PI / 2, 0], color: 0x6a4a3a,
        }));
      }
    }
    plain.push(box(s.r * 2, 0.3, s.r * 2, { at: [s.x, s.y0 - 0.1, s.z], color: 0x6a4a3a }));
    const staves = 32;
    for (let i = 0; i < staves; i++) {
      const a = (i / staves) * Math.PI * 2;
      plain.push(box((Math.PI * 2 * s.r) / staves + 0.02, h, 0.2, {
        at: [s.x + Math.sin(a) * (s.r - 0.1), s.y0 + h / 2, s.z + Math.cos(a) * (s.r - 0.1)], rot: [0, a, 0], color: pick([0xa06d4e, 0x93634a, 0xad7856, 0x8a5b43]),
      }));
    }
    for (const y of [0.7, 2, 3.4, 5]) plain.push(tube(s.r + 0.06, s.r + 0.06, 0.12, { at: [s.x, s.y0 + y, s.z], color: 0x4d4350 }, 32));
    plain.push(tube(0.1, s.r + 0.4, 2.1, { at: [s.x, s.y1 + 1, s.z], color: 0x4a5f78 }, 24));
  },
  skylight(s, { plain, glow }) {
    const w = s.hw * 2, d = s.hd * 2;
    plain.push(box(w, s.y1 - 0.06, d, { at: [s.x, (s.y1 - 0.06) / 2, s.z], color: 0x4b5a6b }));
    const nx = 4, nz = 3, pw = (w - 0.3) / nx, pd = (d - 0.3) / nz;
    for (let i = 0; i < nx; i++) {
      for (let j = 0; j < nz; j++) {
        glow.push(box(pw - 0.16, 0.05, pd - 0.16, {
          at: [s.x - w / 2 + 0.15 + pw * (i + 0.5), s.y1 - 0.04, s.z - d / 2 + 0.15 + pd * (j + 0.5)], color: pick([0xf7c987, 0xf2b978, 0xe9a96d, 0x9fb7c9]),
        }));
      }
    }
  },
  duct(s, { plain }) {
    plain.push(box(s.hw * 2, s.y1 - 0.12, s.hd * 2 - 0.1, { at: [s.x, (s.y1 - 0.12) / 2 + 0.12, s.z], color: 0xc2c4cc }));
    for (let x = -s.hw + 0.1; x <= s.hw; x += 1.96) plain.push(box(0.14, s.y1 - 0.06, s.hd * 2, { at: [s.x + x, s.y1 / 2 + 0.03, s.z], color: 0x9698a6 }));
    for (const x of [-4.4, 0, 4.4]) plain.push(box(0.5, 0.14, s.hd * 2 - 0.3, { at: [s.x + x, 0.07, s.z], color: 0x55505f }));
  },
  pallet(s, { plain }) {
    const n = 5, w = s.hw * 2;
    for (let i = 0; i < n; i++) plain.push(box(w / n - 0.07, 0.08, s.hd * 2, { at: [s.x - s.hw + (w / n) * (i + 0.5), s.y1 - 0.04, s.z], color: pick([0xc99a63, 0xb98a55, 0xd5a871]) }));
    for (const z of [-1, 0, 1]) plain.push(box(w, s.y1 - 0.1, 0.16, { at: [s.x, (s.y1 - 0.1) / 2, s.z + z * (s.hd - 0.12)], color: 0x94693f }));
  },
  planter(s, { plain }) {
    plain.push(box(s.hw * 2, s.y1 - 0.08, s.hd * 2, { at: [s.x, (s.y1 - 0.08) / 2, s.z], color: 0x8c5f43 }), box(s.hw * 2 - 0.2, 0.06, s.hd * 2 - 0.2, { at: [s.x, s.y1 - 0.05, s.z], color: 0x4a352c }));
    for (let x = -s.hw + 0.5; x < s.hw - 0.2; x += 0.62) {
      // seedlings low enough for a bird to stand among
      const h = rand(0.18, 0.42), z = s.z + rand(0.1, 0.6);
      plain.push(tube(0.02, 0.02, h, { at: [s.x + x, s.y1 + h / 2 - 0.05, z], color: 0x58824a }, 5));
      for (let i = 0; i < 4; i++) {
        plain.push(part(new THREE.SphereGeometry(0.13, 6, 5), { at: [s.x + x + rand(-0.13, 0.13), s.y1 + h + rand(-0.12, 0.05), z + rand(-0.13, 0.13)], scale: [1, 0.45, 1], color: pick([0x5f9a4e, 0x6fae57, 0x4c8446]) }));
      }
      if (rng() < 0.5) plain.push(part(new THREE.SphereGeometry(0.06, 7, 6), { at: [s.x + x + 0.1, s.y1 + h * 0.8, z + 0.1], color: 0xe2492f }));
    }
  },
  cooler(s, { plain }) {
    const w = s.hw * 2, d = s.hd * 2;
    plain.push(box(w, s.y1 - 0.16, d, { at: [s.x, (s.y1 - 0.16) / 2, s.z], color: 0xd8412f }), box(w + 0.06, 0.16, d + 0.06, { at: [s.x, s.y1 - 0.08, s.z], color: 0xf6efe2 }));
  },
  dish(s, { plain, glow }) {
    const bowl = (r, color) => part(new THREE.SphereGeometry(r, 22, 6, 0, Math.PI * 2, 0, 0.85), { at: [0, -r, 0], rot: [Math.PI, 0, 0], color }).translate(0, r * 2, 0);
    const up = (g) => g.rotateX(0.75).rotateY(0.7).translate(s.x, 1.32, s.z); // looks up, away from the hut
    plain.push(
      tube(s.r, s.r + 0.06, 0.16, { at: [s.x, 0.08, s.z], color: 0x55505f }, 14), tube(0.1, 0.15, 1.2, { at: [s.x, 0.7, s.z], color: 0x8a8296 }, 10),
      up(bowl(1.12, 0xece7df)), up(tube(0.025, 0.025, 0.75, { at: [0, 0.42, 0], color: 0x55505f }, 6)), up(tube(0.86, 0.86, 0.05, { at: [0, 0.37, 0], color: 0xc9c2b8 }, 22).scale(1, 1, 1)),
    );
    glow.push(up(part(new THREE.SphereGeometry(0.07, 8, 6), { at: [0, 0.84, 0], color: 0xff5c48 })));
  },
  toolbox(s, { plain, glow }) {
    const w = s.hw * 2, d = s.hd * 2, long = w > d;
    plain.push(
      box(w, 0.3, d, { at: [s.x, 0.15, s.z], color: 0x2467c9 }), box(w + 0.04, 0.05, d + 0.04, { at: [s.x, 0.31, s.z], color: 0x173f80 }),
      box(long ? w * 0.94 : w * 0.7, 0.1, long ? d * 0.7 : d * 0.94, { at: [s.x, 0.38, s.z], color: 0x2f7ae0 }),
      box(long ? 0.5 : 0.07, 0.05, long ? 0.07 : 0.5, { at: [s.x, 0.54, s.z], color: 0x22252e }),
    );
    for (const k of [-0.22, 0.22]) plain.push(box(0.05, 0.12, 0.05, { at: [s.x + (long ? k : 0), 0.48, s.z + (long ? 0 : k)], color: 0x22252e }));
    for (const k of [-1, 1]) glow.push(box(long ? 0.12 : w + 0.06, 0.1, long ? d + 0.06 : 0.12, { at: [s.x + (long ? k * w * 0.32 : 0), 0.26, s.z + (long ? 0 : k * d * 0.32)], color: 0xffd34d }));
  },
};

function fuseBox({ x, z, yaw }, plain, glow) {
  const put = (g) => g.rotateY(yaw).translate(x, 0, z);
  plain.push(
    put(box(0.86, 1.06, 0.16, { at: [0, 0.98, 0.08], color: 0x3f4654 })), put(box(0.74, 0.94, 0.05, { at: [0, 0.98, 0.18], color: 0xf2c230 })),
    put(box(0.1, 0.45, 0.1, { at: [0.2, 0.24, 0.06], color: 0x3f4654 })), put(box(0.05, 0.16, 0.05, { at: [0.29, 0.95, 0.22], color: 0x3f4654 })),
    // a flash of lightning
    put(box(0.09, 0.3, 0.02, { at: [0.03, 1.1, 0.21], rot: [0, 0, -0.45], color: 0x241b36 })), put(box(0.24, 0.07, 0.02, { at: [0, 0.98, 0.21], rot: [0, 0, 0.25], color: 0x241b36 })),
    put(box(0.09, 0.3, 0.02, { at: [-0.03, 0.85, 0.21], rot: [0, 0, -0.45], color: 0x241b36 })),
  );
  glow.push(put(part(new THREE.SphereGeometry(0.05, 8, 6), { at: [-0.28, 1.36, 0.21], color: 0xff5c48 })));
}

function gutter(plain) {
  // pipes along the walls, tight to the edge
  for (const [x, z, w, d] of [[8, -ROOF_Z + 0.14, 30, 0.2], [ROOF_X - 0.14, 12, 0.2, 14], [-ROOF_X + 0.14, -4, 0.2, 9]]) {
    plain.push(box(w, 0.18, d, { at: [x, 0.5, z], color: 0xa85b46 }));
  }
}

function antennas(plain, glow) {
  const hut = SOLIDS.find((s) => s.kind === 'hut');
  const x = hut.x + 1.5, z = hut.z, y = hut.y1 + 0.35;
  plain.push(tube(0.06, 0.08, 5, { at: [x, y + 2.5, z], color: 0x4b4458 }, 6));
  for (const [h, w] of [[2.4, 2.6], [3.2, 2.1], [4, 1.6], [4.7, 1.1]]) plain.push(box(w, 0.06, 0.06, { at: [x, y + h, z], color: 0x4b4458 }));
  glow.push(part(new THREE.SphereGeometry(0.13, 8, 6), { at: [x, y + 5.1, z], color: 0xff5c48 }));
  plain.push(
    part(new THREE.SphereGeometry(1.2, 18, 8, 0, Math.PI * 2, 0, 0.95), { at: [hut.x - 2, y + 0.9, z + 1.2], rot: [-2.1, 0.5, 0], color: 0xe6e0d8 }),
    tube(0.08, 0.1, 1, { at: [hut.x - 2, y + 0.5, z + 0.9], color: 0x4b4458 }, 6),
  );
}

function sign() {
  const group = new THREE.Group();
  const W = 26, H = 5.6;
  const face = canvasTexture(1664, 360, (g, w, h) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `900 ${h * 0.86}px "Bowlby One", "Arial Black", Impact, sans-serif`;
    g.lineJoin = 'round';
    g.strokeStyle = '#7d2a35';
    g.lineWidth = 26;
    g.strokeText('COO-OP', w / 2, h * 0.54, w * 0.95);
    g.fillStyle = '#ff6a4d';
    g.fillText('COO-OP', w / 2, h * 0.54, w * 0.95);
    g.strokeStyle = '#ffe9c0';
    g.lineWidth = 7;
    g.strokeText('COO-OP', w / 2, h * 0.54, w * 0.95);
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map: face, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide, fog: false }));
  board.position.set(3, 7.2, -ROOF_Z - 3);
  group.add(board);
  const bars = [];
  for (let x = -W / 2 + 1; x <= W / 2; x += 4) bars.push(box(0.14, 12, 0.14, { at: [3 + x, 3.4, -ROOF_Z - 3.3], color: 0x3d3650 }), box(0.1, 9, 0.1, { at: [3 + x, 2.6, -ROOF_Z - 4.6], rot: [0.3, 0, 0], color: 0x3d3650 }));
  for (const y of [4.3, 7.2, 10]) bars.push(box(W, 0.12, 0.12, { at: [3, y, -ROOF_Z - 3.3], color: 0x3d3650 }));
  group.add(new THREE.Mesh(merge(bars), new THREE.MeshLambertMaterial({ vertexColors: true })));
  return group;
}

/** Sheets on a line. They hide a bird's body but not its feet, and bullets go through. */
function laundry() {
  const { x0, x1, z, height } = LAUNDRY;
  const cloth = [[0xf4ede0, 2.6], [0xe8745f, 1.5], [0x7fb0ad, 2.4], [0xf2c464, 1.3], [0xf4ede0, 2.2]];
  let x = x0 + 0.4;
  const list = cloth.map(([color, w], n) => {
    const h = n % 2 ? 1.7 : 2.4;
    const geo = new THREE.PlaneGeometry(w, h, 8, 6);
    const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color, side: THREE.DoubleSide }));
    mesh.position.set(x + w / 2, height - 0.12 - h / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    x += w + 0.28;
    const p = geo.attributes.position;
    return {
      mesh,
      wave(t) {
        for (let i = 0; i < p.count; i++) {
          const down = (h / 2 - p.getY(i)) / h;
          p.setZ(i, Math.sin(p.getX(i) * 2.2 + t * 1.7 + n) * 0.16 * down + Math.sin(t * 0.9 + n * 2) * 0.22 * down * down);
        }
        p.needsUpdate = true;
        geo.computeVertexNormals();
      },
    };
  });
  const line = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.03, 0.03), new THREE.MeshBasicMaterial({ color: 0x3d3650 }));
  line.position.set((x0 + x1) / 2, height - 0.1, z);
  return [...list, { mesh: line, wave() {} }];
}

// --- textures -------------------------------------------------------------

function floorTexture() {
  const S = 36; // pixels per unit
  return canvasTexture(ROOF_X * 2 * S, ROOF_Z * 2 * S, (g, w, h) => {
    g.fillStyle = '#c9b49c';
    g.fillRect(0, 0, w, h);
    // big worn slabs
    const n = 14, m = 10;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < m; j++) {
        g.fillStyle = pick(['rgba(255,240,215,.16)', 'rgba(120,80,80,.1)', 'rgba(255,220,190,.1)', 'rgba(90,70,90,.07)', 'transparent']);
        g.fillRect((i * w) / n, (j * h) / m, w / n, h / m);
      }
    }
    for (let i = 0; i < 26000; i++) {
      g.fillStyle = pick(['rgba(80,58,62,.18)', 'rgba(255,245,225,.24)', 'rgba(140,100,85,.2)']);
      g.fillRect(rng() * w, rng() * h, rand(1, 3.4), rand(1, 3.4));
    }
    // damp patches
    for (let i = 0; i < 18; i++) {
      const x = rng() * w, y = rng() * h, r = rand(60, 210);
      const q = g.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, 'rgba(84,62,74,.2)');
      q.addColorStop(0.8, 'rgba(84,62,74,.12)');
      q.addColorStop(1, 'rgba(84,62,74,0)');
      g.fillStyle = q;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    // a landing pad for pigeons
    const px = (8 + ROOF_X) * S, py = (-4 + ROOF_Z) * S;
    g.globalAlpha = 0.55;
    g.strokeStyle = g.fillStyle = '#fff1da';
    g.lineWidth = 15;
    g.beginPath();
    g.arc(px, py, 4.3 * S, 0, 7);
    g.stroke();
    g.font = `900 ${5.4 * S}px "Bowlby One", "Arial Black", Impact, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('P', px + 4, py + 8);
    g.globalAlpha = 1;
    g.globalCompositeOperation = 'source-atop';
    for (let i = 0; i < 900; i++) {
      const a = rng() * 7, r = Math.sqrt(rng()) * 5 * S;
      g.fillStyle = 'rgba(201,180,156,.75)';
      g.fillRect(px + Math.cos(a) * r, py + Math.sin(a) * r, rand(2, 13), rand(2, 8));
    }
    g.globalCompositeOperation = 'source-over';
    // tar seams
    g.strokeStyle = 'rgba(66,50,62,.55)';
    g.lineCap = 'round';
    for (let i = 1; i < n; i += 2) {
      g.lineWidth = rand(5, 8);
      g.beginPath();
      for (let y = 0; y <= h; y += 40) g.lineTo((i * w) / n + rand(-3, 3), y);
      g.stroke();
    }
    for (let j = 2; j < m; j += 4) {
      g.lineWidth = rand(5, 8);
      g.beginPath();
      for (let x = 0; x <= w; x += 40) g.lineTo(x, (j * h) / m + rand(-3, 3));
      g.stroke();
    }
    // where some missions take place
    g.lineCap = 'butt';
    for (const { x, z } of CROSSES) {
      const cx = (x + ROOF_X) * S, cy = (z + ROOF_Z) * S, r = 0.8 * S;
      for (const [color, width] of [['rgba(255,241,218,.75)', 25], ['#d3301f', 17]]) {
        g.strokeStyle = color;
        g.lineWidth = width;
        g.beginPath();
        g.moveTo(cx - r, cy - r); g.lineTo(cx + r, cy + r); g.moveTo(cx + r, cy - r); g.lineTo(cx - r, cy + r);
        g.stroke();
      }
    }
    // what pigeons leave behind
    for (let i = 0; i < 240; i++) {
      const x = rng() * w, y = rng() * h, r = rand(2, 6);
      g.fillStyle = 'rgba(250,247,240,.85)';
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      for (let k = 0; k < 4; k++) {
        const u = x + rand(-10, 10), v = y + rand(-10, 10), q = rand(0.8, 2.4);
        g.moveTo(u + q, v);
        g.arc(u, v, q, 0, 7);
      }
      g.fill();
      g.fillStyle = 'rgba(92,96,84,.8)';
      g.beginPath();
      g.arc(x, y, r * 0.4, 0, 7);
      g.fill();
    }
  });
}

const brickTexture = () => canvasTexture(256, 256, (g) => {
  g.fillStyle = '#bda99a';
  g.fillRect(0, 0, 256, 256);
  for (let r = 0; r < 8; r++) {
    for (let c = -1; c < 4; c++) {
      g.fillStyle = pick(['#f6e3d4', '#e9d0c0', '#ffeee0', '#dfc4b6', '#f1dccd']);
      g.fillRect(c * 64 + (r % 2 ? 32 : 0) + 2, r * 32 + 2, 60, 28);
    }
  }
}, { repeat: [1, 1] });

// --- the city -------------------------------------------------------------

function sky() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { sun: { value: new THREE.Vector3(-34, 12, 26).normalize() } },
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 sun;
      void main(){
        vec3 n = normalize(d);
        float h = clamp(n.y, -.1, 1.);
        vec3 low = vec3(.94,.60,.40), mid = vec3(.78,.50,.52), high = vec3(.20,.27,.50);
        vec3 c = mix(low, mid, smoothstep(.0,.22,h));
        c = mix(c, high, smoothstep(.12,.75,h));
        float s = max(dot(n, sun), 0.);
        c += vec3(1.,.62,.28) * (pow(s, 6.) * .28 + pow(s, 60.) * .5 + smoothstep(.9985,.9992,s) * 2.);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 20), mat);
  m.renderOrder = -1;
  return m;
}

function clouds() {
  const puff = canvasTexture(256, 128, (g, w, h) => {
    for (let i = 0; i < 26; i++) {
      const x = rand(50, w - 50), y = h * 0.62 - Math.abs(rand(-1, 1)) * 34, r = rand(14, 40);
      const q = g.createRadialGradient(x, y, 0, x, y, r);
      q.addColorStop(0, 'rgba(255,255,255,.34)');
      q.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = q;
      g.fillRect(x - r, y - r, r * 2, r * 2);
    }
  });
  return Array.from({ length: 12 }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff, color: i % 3 ? 0xffc9a8 : 0xf09a90, fog: false, depthWrite: false, opacity: 0.8 }));
    const a = (i / 12) * Math.PI * 2 + rand(-0.2, 0.2), d = rand(420, 560);
    s.position.set(Math.sin(a) * d, rand(80, 210), Math.cos(a) * d);
    s.scale.set(rand(150, 300), rand(40, 80), 1);
    return s;
  });
}

function city() {
  const N = 16;
  const lights = [];
  const draw = (emissive) => (g, w, h) => {
    g.fillStyle = emissive ? '#000' : '#fff';
    g.fillRect(0, 0, w, h);
    const c = w / N;
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const on = (lights[i * N + j] ??= rng() < 0.22 ? pick(['#ffcf7a', '#ffe0a0', '#ffb765']) : '');
        g.fillStyle = emissive ? on || '#000' : on || pick(['#6d6f8c', '#7d7c96', '#5f6382']);
        g.fillRect(i * c + c * 0.24, j * c + c * 0.2, c * 0.52, c * 0.56);
      }
    }
  };
  const map = canvasTexture(512, 512, draw(false), { repeat: [1, 1] });
  const emissiveMap = canvasTexture(512, 512, draw(true), { repeat: [1, 1] });
  const walls = [], tops = [];
  const block = (x, z, w, d, top, color) => {
    const base = -90, h = top - base;
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv, ox = Math.floor(rng() * N) / N, oy = Math.floor(rng() * N) / N;
    [[d, h], [d, h], [0, 0], [0, 0], [w, h], [w, h]].forEach(([a, b], f) => {
      const cols = Math.max(0, Math.round(a / 3)), rows = Math.round(b / 3.6);
      for (let i = f * 4; i < f * 4 + 4; i++) uv.setXY(i, ox + (uv.getX(i) * cols) / N, oy + (uv.getY(i) * rows) / N);
    });
    walls.push(part(g, { at: [x, base + h / 2, z], color }));
    tops.push(box(w + 0.8, 0.8, d + 0.8, { at: [x, top, z], color: new THREE.Color(color).multiplyScalar(0.8).getHex() }));
    if (rng() < 0.45) tops.push(box(w * 0.35, 4, d * 0.35, { at: [x + rand(-1, 1) * w * 0.25, top + 2, z + rand(-1, 1) * d * 0.25], color: 0x7c6f80 }));
    if (rng() < 0.16) {
      tops.push(tube(2.4, 2.4, 4.5, { at: [x, top + 5.5, z], color: 0x8a6250 }, 10), tube(0.1, 2.7, 1.8, { at: [x, top + 8.5, z], color: 0x55607a }, 10));
      for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tops.push(box(0.3, 3.4, 0.3, { at: [x + a * 1.6, top + 1.7, z + b * 1.6], color: 0x5a4a50 }));
    }
  };
  const colors = [0xd09a86, 0xb9879a, 0xa98fae, 0xe0b395, 0x9b8fb3, 0xc7a398];
  // our own building goes down to the street
  walls.push(part(new THREE.BoxGeometry(ROOF_X * 2 + 1.6, 88, ROOF_Z * 2 + 1.6), { at: [0, -46, 0], color: 0xc98a72 }));
  for (let gx = -9; gx <= 9; gx++) {
    for (let gz = -9; gz <= 9; gz++) {
      const x = gx * 34 + rand(-5, 5), z = gz * 34 + rand(-5, 5);
      if (Math.abs(x) < 52 && Math.abs(z) < 46) continue;
      const far = Math.hypot(x, z);
      if (far > 310) continue;
      const top = far < 90 ? rand(-22, -5) : rand(-26, 4) + (rng() < 0.24 ? rand(14, 60) : 0);
      block(x, z, rand(16, 25), rand(16, 25), top, pick(colors));
    }
  }
  const street = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x5b4f68 }));
  street.position.y = -90;
  return [
    new THREE.Mesh(merge(walls), new THREE.MeshLambertMaterial({ vertexColors: true, map, emissiveMap, emissive: 0xffffff, emissiveIntensity: 0.75 })),
    new THREE.Mesh(merge(tops), new THREE.MeshLambertMaterial({ vertexColors: true })),
    street,
  ];
}
