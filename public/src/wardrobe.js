// The row of hats in the menu, each on a pigeon's head.
import * as THREE from 'three';
import { HATS } from '../shared/config.js';
import { headOf, LOOKS } from './birds.js';
import { hatShapes } from './hats.js';

const SIZE = 128;

/** A picture of each hat, as addresses for <img>. */
function pictures() {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setSize(SIZE, SIZE, false);
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(24, 1, 0.1, 10);
  const sun = new THREE.DirectionalLight(0xffe2bd, 3);
  sun.position.set(1.5, 2.5, 2);
  scene.add(sun, new THREE.HemisphereLight(0xdfe4ff, 0xc98f6d, 1.7));
  camera.position.set(0.95, 0.62, 1.25);
  camera.lookAt(0, 0.36, 0.03);
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, side: THREE.DoubleSide });
  const hat = new THREE.Mesh(undefined, paint);
  scene.add(new THREE.Mesh(headOf(LOOKS[0]), paint), hat);
  const list = hatShapes().map((shape) => {
    hat.geometry = shape;
    renderer.render(scene, camera);
    return renderer.domElement.toDataURL();
  });
  renderer.dispose();
  renderer.forceContextLoss();
  return list;
}

/** Fills the fieldset `box`. Calls onPick with an index into HATS, or -1 for any hat. */
export function wardrobe(box, chosen, onPick) {
  const shots = pictures();
  const label = box.querySelector('b');
  const tell = (i) => { label.textContent = i < 0 ? 'Any hat' : HATS[i]; };
  const choice = (i) => {
    const l = document.createElement('label'), radio = document.createElement('input');
    Object.assign(radio, { type: 'radio', name: 'hat', value: i, checked: i === chosen });
    radio.setAttribute('aria-label', i < 0 ? 'Any hat' : HATS[i]);
    radio.addEventListener('change', () => { tell(i); onPick(i); });
    const face = document.createElement(i < 0 ? 'span' : 'img');
    if (i < 0) face.textContent = '?';
    else Object.assign(face, { src: shots[i], alt: '' });
    l.append(radio, face);
    return l;
  };
  box.querySelector('div').replaceChildren(...[-1, ...HATS.keys()].map(choice));
  tell(chosen);
}
