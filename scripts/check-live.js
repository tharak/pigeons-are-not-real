// Opens a published copy of the game in two browsers, hosts in one and joins
// from the other, through the same meeting point real players use.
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
  failed = false;
} catch (e) { console.log(`Failed: ${e.message}`); }
await browser.close();
process.exit(failed ? 1 : 0);
