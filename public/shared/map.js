// The rooftop: solid shapes used by movement, bullets, camera and pathfinding.
// `kind` tells the renderer what to draw at each one.
import { ROOF_X, ROOF_Z } from './config.js';

const box = (kind, x, z, w, d, y1, y0 = 0) => ({ type: 'box', kind, x, z, hw: w / 2, hd: d / 2, y0, y1 });
const cyl = (kind, x, z, r, y1, y0 = 0) => ({ type: 'cyl', kind, x, z, r, hw: r, hd: r, y0, y1 });

const W = 0.8; // parapet thickness
export const PARAPET_HEIGHT = 1.3;
export const TOWER = { x: 19, z: -12, leg: 2.7 };
export const LAUNDRY = { x0: -4, x1: 8, z: 15.5, height: 3.7 };

export const SOLIDS = [
  // walls around the roof, just outside the walkable area
  box('parapet', 0, -ROOF_Z - W / 2, ROOF_X * 2 + W * 2, W, PARAPET_HEIGHT),
  box('parapet', 0, ROOF_Z + W / 2, ROOF_X * 2 + W * 2, W, PARAPET_HEIGHT),
  box('parapet', -ROOF_X - W / 2, 0, W, ROOF_Z * 2, PARAPET_HEIGHT),
  box('parapet', ROOF_X + W / 2, 0, W, ROOF_Z * 2, PARAPET_HEIGHT),

  // tall things to hide behind
  box('hut', -19, -12, 8, 7, 7),
  box('ac', 0, -15, 4, 3, 2.6),
  box('ac', 6.5, -15, 4, 3, 2.6),
  box('ac', -24.5, 6, 3, 4, 2.6),
  box('chimney', -12, 14, 2.4, 2.4, 4.4),
  box('chimney', 23.5, 7, 2.4, 3.4, 4.8),
  box('crate', 15.6, -3.6, 1.5, 1.5, 1.5),
  cyl('vent', -14, -2, 0.7, 1.7),
  cyl('vent', 13, 14, 0.7, 1.7),
  cyl('vent', 23, -2.5, 0.7, 1.7),
  cyl('vent', -4, -9, 0.6, 1.3),
  cyl('post', LAUNDRY.x0, LAUNDRY.z, 0.12, LAUNDRY.height),
  cyl('post', LAUNDRY.x1, LAUNDRY.z, 0.12, LAUNDRY.height),

  // water tower: four legs you can walk between, tank overhead
  ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([a, b]) =>
    cyl('leg', TOWER.x + a * TOWER.leg, TOWER.z + b * TOWER.leg, 0.28, 5)),
  cyl('tank', TOWER.x, TOWER.z, 3.9, 11, 5),

  // low things a little jump gets you onto
  box('skylight', -7, 4, 7, 5, 0.6),
  box('duct', 9, 5, 12, 1.4, 0.55),
  box('pallet', 13.6, -5.4, 2, 1.6, 0.4),
  box('pallet', -2, -4, 2.4, 2, 0.4),
  box('planter', 19, 17.6, 9, 1.8, 0.6),
  box('planter', -21.5, 17.6, 7, 1.8, 0.6),
  box('cooler', -9.6, -16.4, 1.7, 1.2, 0.6),

  // where secret missions take players
  cyl('dish', -21.5, 11.5, 0.45, 1.5),
  cyl('dish', 3, -9, 0.45, 1.5),
  cyl('dish', 19, 1.6, 0.45, 1.5),
  box('toolbox', -26, -4.5, 0.6, 1.1, 0.5),
  box('toolbox', 26, -17.8, 1.1, 0.6, 0.5),
  box('toolbox', 26.4, 14.5, 0.6, 1.1, 0.5),
  box('toolbox', -8, 18, 1.1, 0.6, 0.5),
];

/** Painted on the floor. */
export const CROSSES = [{ x: -19, z: 0.5 }, { x: 1, z: 10.5 }, { x: 20, z: 12.5 }];
/** On walls, facing `yaw`. */
export const FUSES = [
  { x: -15, z: -9.8, yaw: Math.PI / 2 }, // the hut
  { x: -13.2, z: 14, yaw: -Math.PI / 2 }, // a chimney
  { x: 8.5, z: -15, yaw: Math.PI / 2 }, // an air conditioner
  { x: ROOF_X, z: 1.5, yaw: -Math.PI / 2 },
];

export const PERCHES = SOLIDS.filter((s) => s.type === 'box' && s.y0 === 0 && s.y1 <= 0.65);
