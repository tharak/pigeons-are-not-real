// Small helpers for building coloured low-poly geometry in code.
import * as THREE from 'three';

const tmp = new THREE.Vector3();

/** Place a geometry and paint its vertices with a colour or a function of position. */
export function part(geo, { at = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1], color = 0xffffff } = {}) {
  const m = new THREE.Matrix4().compose(
    new THREE.Vector3(...at),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)),
    typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale),
  );
  geo.applyMatrix4(m);
  const pos = geo.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    c.set(typeof color === 'function' ? color(tmp.fromBufferAttribute(pos, i)) : color);
    c.toArray(col, i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return geo;
}

export const ball = (w = 18, h = 14) => new THREE.SphereGeometry(1, w, h);
export const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), Math.min(1, Math.max(0, t)));

/** Join geometries into one, so that they draw in a single call. */
export function merge(list) {
  const names = ['position', 'normal', 'color', 'uv'].filter((n) => list.every((g) => g.attributes[n]));
  const out = new THREE.BufferGeometry();
  const total = list.reduce((s, g) => s + g.attributes.position.count, 0);
  for (const n of names) {
    const size = list[0].attributes[n].itemSize;
    const a = new Float32Array(total * size);
    let o = 0;
    for (const g of list) { a.set(g.attributes[n].array, o); o += g.attributes[n].array.length; }
    out.setAttribute(n, new THREE.BufferAttribute(a, size));
  }
  const index = [];
  let base = 0;
  for (const g of list) {
    const count = g.attributes.position.count;
    if (g.index) for (const i of g.index.array) index.push(i + base);
    else for (let i = 0; i < count; i++) index.push(i + base);
    base += count;
  }
  out.setIndex(index);
  return out;
}

export function canvasTexture(w, h, draw, { repeat } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(...repeat);
  }
  return t;
}
