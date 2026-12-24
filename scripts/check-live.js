// Opens a published copy of the game in two browsers, hosts in one and joins
// from the other, through the same meeting point real players use. Then the host
// leaves, and the friend takes the game over under the same link.
//   node scripts/check-live.js https://someone.github.io/pigeons-are-not-real/
// Needs playwright-core and Chrome; the website workflow runs it after each deploy.
import { chromium } from 'playwright-core';

const url = process.argv[2];
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : { channel: 'chrome' }),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
const open = async (address, who) => {
  const page = await (await browser.newContext({ viewport: { width: 480, height: 300 } })).newPage();
  page.setDefaultTimeout(45000);
  page.on('pageerror', (e) => console.log(`${who}: ${e.message}`));
  // a new version can take a moment to reach every cache
  for (let tries = 1; ; tries++) {
    await page.goto(address);
    if (await page.locator('#onlineForm').count()) break;
    if (tries === 6) throw new Error(`${address} shows "${await page.title()}", not the game. Is Settings > Pages > Source set to "GitHub Actions"?`);
    await page.waitForTimeout(5000);
  }
  await page.waitForSelector('#onlineForm:not([hidden])');
  return page;
};
const playing = (page) => page.waitForFunction(() => {
  const error = document.getElementById('error').textContent;
  if (error) throw new Error(error);
  return window.pigeonGame.match?.snap?.phase === 'playing';
});

let failed = true;
try {
  const host = await open(url, 'host');
  await host.click('#host');
  await host.waitForFunction(() => window.pigeonGame.match?.snap && !window.pigeonGame.match.conn.status);
  const code = await host.evaluate(() => window.pigeonGame.match.code);
  console.log('Hosting.');
  const friend = await open(`${url}?room=${code}`, 'friend');
  await friend.click('#join');
  await Promise.all([playing(host), playing(friend)]);
  console.log('A friend joined and the match is on.');

  await host.keyboard.press('Escape'); // during a match the mouse belongs to the game
  await host.click('#leave');
  await friend.waitForFunction(() => document.getElementById('error').textContent);
  await friend.click('#host');
  await friend.waitForFunction(() => window.pigeonGame.match?.snap && !window.pigeonGame.match.conn.status);
  await host.goto(`${url}?room=${code}`);
  await host.waitForSelector('.invited #join');
  await host.click('#join');
  await Promise.all([playing(host), playing(friend)]);
  console.log('The friend took over, and the link still works.');

  // only for information: some networks allow no direct connection and need this
  const relay = await friend.evaluate(() => new Promise((done) => {
    const pc = new RTCPeerConnection({ ...window.peerjs.util.defaultConfig, iceTransportPolicy: 'relay' });
    pc.onicecandidate = (e) => { if (e.candidate) done('works'); };
    pc.createDataChannel('x');
    pc.createOffer().then((o) => pc.setLocalDescription(o));
    setTimeout(done, 15000, 'does not answer');
  }));
  console.log(`The relay for strict networks ${relay}.`);
  failed = false;
} catch (e) { console.log(`Failed: ${e.message}`); }
await browser.close();
process.exit(failed ? 1 : 0);
