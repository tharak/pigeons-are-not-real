// The parts of a robot pigeon, which is what a player's bird looks like. It has
// the size and the paint of an ordinary one (`k`, see LOOKS in birds.js), over
// flat steel panels, with camera eyes, an antenna and piston legs. The plates on
// its back light up from the tail forward as the laser charges.
import * as THREE from 'three';
import { ball, merge, mix, part } from './geo.js';

const STEEL = 0xa8c0dc, DARK = 0x323a49, JOINT = 0x66758a, RED = 0xff2a1c, BLUE = 0x66d9ff;
const panel = (h) => ball(9, h).rotateX(Math.PI / 2); // few faces, so that they show

// where the plates sit on the back: height, distance forward, size
export const PLATES = [[0.04, -0.31, 0.65], [0.115, -0.21, 0.9], [0.165, -0.1, 1.15], [0.195, 0.01, 1.05], [0.225, 0.12, 0.75]];
const plate = (color) => part(new THREE.ConeGeometry(0.062, 0.17, 4), { at: [0, 0.055, -0.02], rot: [-0.4, 0, 0], scale: [0.32, 1, 1], color });
export const litPlate = () => plate(BLUE);

export function robotBody(k) {
  const tilt = [-0.22, 0, 0];
  // a dark seam around the body at `z`, with bolts along its upper half
  const seam = (z) => {
    const r = Math.sqrt(1 - (z / 0.37) ** 2);
    const y = z * 0.22;
    const bolts = [-1.1, -0.55, 0, 0.55, 1.1].map((a) => part(ball(5, 4), {
      at: [Math.sin(a) * 0.212 * r, y + Math.cos(a) * 0.207 * r, z + 0.035], scale: 0.013, color: DARK,
    }));
    return [part(new THREE.TorusGeometry(1, 0.045, 4, 18), { at: [0, y, z], rot: tilt, scale: [0.206 * r, 0.201 * r, 0.2], color: DARK }), ...bolts];
  };
  const wing = (side) => part(panel(9), {
    at: [side * 0.18, 0.045, -0.09], rot: [-0.16, side * 0.09, side * -0.14], scale: [0.05, 0.15, 0.36],
    color: (v) => (v.z < -0.3 ? k.bar : v.z > 0.12 ? STEEL : mix(k.wing, STEEL, 0.25)),
  });
  const blade = (i) => part(new THREE.BoxGeometry(0.058, 0.02, 0.36), {
    at: [i * 0.068, -0.1 - Math.abs(i) * 0.008, -0.46], rot: [-0.34, i * -0.13, 0], color: i ? STEEL : k.tip,
  });
  return merge([
    part(panel(8), { rot: tilt, scale: [0.205, 0.2, 0.37], color: (v) => mix(k.chest, mix(k.back, STEEL, 0.55), (0.24 - v.z) * 4) }),
    part(ball(9, 7), { at: [0, 0.05, 0.15], scale: [0.18, 0.185, 0.19], color: STEEL }),
    ...seam(-0.02), ...seam(-0.2),
    // a loudspeaker for the cooing
    ...[-0.045, 0, 0.045].map((y) => part(new THREE.BoxGeometry(0.13, 0.016, 0.03), { at: [0, 0.03 + y, 0.335 - Math.abs(y) * 0.25], color: DARK })),
    blade(-1), blade(0), blade(1),
    ...PLATES.map(([y, z, s]) => plate(JOINT).scale(s, s, s).translate(0, y, z)),
    wing(1), wing(-1),
    ...[1, -1].map((s) => part(new THREE.CylinderGeometry(0.05, 0.05, 0.05, 8), { at: [s * 0.085, -0.17, 0], rot: [0, 0, Math.PI / 2], color: JOINT })),
  ]);
}

export function robotHead(k) {
  const rings = [0, 1, 2, 3, 4].map((i) => part(new THREE.CylinderGeometry(0.095 - i * 0.004, 0.104 - i * 0.004, 0.04, 10), {
    at: [0, 0.015 + i * 0.046, -0.03 + i * 0.011], rot: [0.2, 0, 0], color: i % 2 ? DARK : mix(k.neck[0], STEEL, 0.35),
  }));
  const socket = (s) => part(new THREE.CylinderGeometry(0.052, 0.058, 0.035, 10), { at: [s * 0.088, 0.29, 0.075], rot: [0, 0, s * -Math.PI / 2], color: DARK });
  return merge([
    ...rings,
    part(ball(8, 6), { at: [0, 0.28, 0.045], scale: [0.1, 0.1, 0.12], color: (v) => (v.y > 0.3 ? mix(k.head, STEEL, 0.3) : STEEL) }),
    part(new THREE.ConeGeometry(0.034, 0.14, 4), { at: [0, 0.262, 0.2], rot: [Math.PI / 2 + 0.16, 0, 0], scale: [1, 1, 0.8], color: DARK }),
    socket(1), socket(-1),
    part(new THREE.CylinderGeometry(0.02, 0.028, 0.03, 8), { at: [0, 0.38, 0.0], color: DARK }),
    part(new THREE.CylinderGeometry(0.007, 0.009, 0.17, 5), { at: [0, 0.46, -0.012], rot: [-0.14, 0, 0], color: JOINT }),
  ]);
}

export const robotLeg = () => merge([
  part(new THREE.CylinderGeometry(0.024, 0.024, 0.1, 6), { at: [0, -0.07, 0], color: STEEL }),
  part(ball(6, 5), { at: [0, -0.13, 0], scale: 0.032, color: DARK }),
  part(new THREE.CylinderGeometry(0.013, 0.013, 0.1, 6), { at: [0, -0.18, 0], color: JOINT }),
  ...[-0.55, 0, 0.55].map((a) => part(new THREE.BoxGeometry(0.028, 0.02, 0.12), {
    at: [Math.sin(a) * 0.06, -0.23, Math.cos(a) * 0.06], rot: [0, a, 0], color: DARK,
  })),
  part(new THREE.BoxGeometry(0.028, 0.02, 0.07), { at: [0, -0.23, -0.04], color: DARK }),
]);

// What follows shines by itself, except for the jaw.
export const robotEyes = () => merge([1, -1].flatMap((s) => [
  part(ball(8, 6), { at: [s * 0.1, 0.29, 0.078], scale: [0.026, 0.038, 0.038], color: RED }),
  part(ball(6, 5), { at: [s * 0.119, 0.301, 0.088], scale: 0.011, color: 0xffd9d0 }),
]));

export const robotBeacon = () => part(ball(8, 6), { scale: 0.036, color: RED }); // at the antenna's tip
export const beaconHalo = () => part(ball(10, 8), { scale: 0.1, color: RED });

/** The lower half of the beak, hinged at its origin. */
export const robotJaw = () => part(new THREE.ConeGeometry(0.026, 0.11, 4), { at: [0, -0.006, 0.05], rot: [Math.PI / 2, 0, 0], scale: [1, 1, 0.6], color: DARK });
export const mouthGlow = () => part(ball(10, 8), { scale: 0.05, color: 0xe6fbff });
export const mouthHalo = () => part(ball(10, 8), { scale: 0.13, color: BLUE });
