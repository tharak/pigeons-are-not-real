// Collects everything a plain web host needs into site/: the game's files and the two libraries.
import { cp, mkdir, rm } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const at = (p) => new URL(p, root);
await rm(at('site/'), { recursive: true, force: true });
await cp(at('public/'), at('site/'), { recursive: true });
await mkdir(at('site/vendor/three/'), { recursive: true });
await mkdir(at('site/vendor/peerjs/'), { recursive: true });
for (const f of ['three.module.js', 'three.core.js']) await cp(at(`node_modules/three/build/${f}`), at(`site/vendor/three/${f}`));
await cp(at('node_modules/peerjs/dist/peerjs.min.js'), at('site/vendor/peerjs/peerjs.min.js'));
console.log('The website is in site/');
