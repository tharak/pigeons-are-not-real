// Collects everything a plain web host needs into site/: the game's files and the two libraries.
// The game goes into a folder named after its contents. Browsers keep files for a while (ten
// minutes from GitHub Pages), and this way they can never mix files of two versions.
import { createHash } from 'node:crypto';
import { cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';

const root = new URL('../', import.meta.url);
const at = (p) => new URL(p, root);
await rm(at('site/'), { recursive: true, force: true });
await cp(at('public/'), at('site/'), { recursive: true });
const hash = createHash('sha256');
for (const dir of ['shared', 'src']) {
  for (const f of (await readdir(at(`public/${dir}/`))).sort()) hash.update(f).update(await readFile(at(`public/${dir}/${f}`)));
}
hash.update(await readFile(at('public/style.css')));
const version = hash.digest('hex').slice(0, 10), home = `v/${version}`;
await mkdir(at(`site/${home}/`), { recursive: true });
for (const f of ['shared', 'src', 'style.css']) await rename(at(`site/${f}`), at(`site/${home}/${f}`));
const swap = async (file, from, to) => {
  const text = await readFile(at(file), 'utf8');
  if (text.split(from).length !== 2) throw new Error(`${file} should have ${from} once`);
  await writeFile(at(file), text.replace(from, to));
};
await swap('site/index.html', 'src="src/main.js"', `src="${home}/src/main.js"`);
await swap('site/index.html', 'href="style.css"', `href="${home}/style.css"`);
await swap(`site/${home}/shared/config.js`, "VERSION = 'dev'", `VERSION = '${version}'`);

await mkdir(at('site/vendor/three/'), { recursive: true });
await mkdir(at('site/vendor/peerjs/'), { recursive: true });
for (const f of ['three.module.js', 'three.core.js']) await cp(at(`node_modules/three/build/${f}`), at(`site/vendor/three/${f}`));
await cp(at('node_modules/peerjs/dist/peerjs.min.js'), at('site/vendor/peerjs/peerjs.min.js'));
console.log(`The website is in site/, version ${version}`);
