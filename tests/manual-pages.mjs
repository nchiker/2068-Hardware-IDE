// The two "Manual" links follow the ROM in use (the menu, a reload, ?appliance, your own ROM), and the pages they open are
// whole: every link inside and every picture is there, nothing meant for developers is left, and the GitHub Pages site
// carries them.   node tests/manual-pages.mjs
import { fileURLToPath } from 'node:url';
import { readFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startBrowser, sleep } from './browser-lib.mjs';
import { checker } from './lib.mjs';
import { manualFor } from '../app/manual-links.js';
import { FORBIDDEN, markdown } from '../tools/manual-build.mjs';
import { SLOTS } from '../core/config.js';

const { check, done } = checker();
const path = (p) => fileURLToPath(new URL(p, import.meta.url));
const WANT = { stock: 'manual/index.html', 'stock-commands': 'manual/index.html', 'leap-v2': 'manual/leap-v2.html', leapnext: 'manual/leapnext.html', leapnextc: 'manual/index.html' };

check('every ROM choice has a manual named for it', JSON.stringify(SLOTS.rom) === JSON.stringify(Object.keys(WANT)) && SLOTS.rom.every((r) => manualFor(r).href === WANT[r]), SLOTS.rom.join());
check('your own ROM files get the lab manual, said as such', manualFor('leapnext', true).href === 'manual/index.html' && manualFor('leapnext', true).title.includes('your own ROM'));
check('the converter makes a table, a list and a code block', markdown('| a |\n|---|\n| `x\\|y` |\n\n- one\n  two\n\n```\n<b>\n```') === '<div class="wide"><table><tr><th>a</th></tr><tr><td><code>x|y</code></td></tr></table></div>\n<ul><li>one\ntwo</li></ul>\n<pre>&lt;b&gt;</pre>');

for (const kind of ['leapnext', 'leap-v2']) {
  const html = readFileSync(path(`../manual/${kind}.html`), 'utf8');
  const ids = new Set([...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]));
  const lost = [...html.matchAll(/ href="#([^"]*)"/g)].map((m) => m[1]).filter((id) => !ids.has(id));
  check(`${kind}: every link inside the page has its place`, lost.length === 0, lost.join(' '));
  const missing = [...html.matchAll(/<img src="([^"]*)"/g)].map((m) => m[1]).filter((src) => !existsSync(path(`../manual/${src}`)));
  check(`${kind}: every picture is there`, missing.length === 0, missing.join(' '));
  check(`${kind}: no developer notes, names or local paths`, !FORBIDDEN[kind].test(html), html.match(FORBIDDEN[kind])?.[0]);
  check(`${kind}: no Markdown left over`, !/\]\(|^#{2,} |\*\*\w/m.test(html.replace(/<(pre|code)>[\s\S]*?<\/\1>/g, '')));
}

const site = mkdtempSync(join(tmpdir(), 'site-'));
execFileSync(process.execPath, [path('../tools/pages-prep.mjs'), site], { stdio: 'pipe' });
check('the GitHub Pages site has the manuals and their pictures', ['manual/index.html', 'manual/leapnext.html', 'manual/leap-v2.html', 'manual/leap-v2/fill_house.png'].every((f) => existsSync(join(site, 'lab', f))));
rmSync(site, { recursive: true, force: true });

const browser = await startBrowser({ outDir: path('../out/manual-pages') });
const evaluate = browser.evaluate;
const links = () => evaluate(`['manual-top', 'manual-link'].map((id) => document.getElementById(id).getAttribute('href')).join()`);
const shows = async (rom) => (await links()) === `${WANT[rom]},${WANT[rom]}` && evaluate(`document.getElementById('manual-top').textContent === '${manualFor(rom).top}' && document.getElementById('manual-link').textContent === '${manualFor(rom).link}'`);
const ready = () => browser.waitFor('globalThis.lab && lab.stats.frames > 10');
const choose = async (rom) => {
  await evaluate(`(() => { const s = document.getElementById('rom'); s.value = '${rom}'; s.dispatchEvent(new Event('change')); })()`);
  await sleep(150);
  if (await evaluate(`!document.getElementById('ask').hidden`)) await browser.click('#ask-yes');
  await browser.waitFor(`lab.slots.rom === '${rom}'`, 5000);
  await sleep(150);
};

await browser.open(); await ready();
for (const rom of [...SLOTS.rom, 'stock']) {
  await choose(rom);
  check(`${rom}: both links follow`, await shows(rom), await links());
}
await choose('leapnext');
await sleep(300);
await browser.reload(); await sleep(500); await ready();
check('the remembered ROM has its manual after a reload', await shows('leapnext'), await links());
await browser.shot('lab');
await browser.send('Page.navigate', { url: `${browser.url}?appliance` }); await sleep(500); await ready();
check('?appliance: no link is shown, and they still point at the right manual', (await shows('leapnext')) && await evaluate(`document.getElementById('manual-top').offsetParent === null`), await links());
await browser.send('Page.navigate', { url: browser.url }); await sleep(500); await ready();
await browser.choose('#file', path('../roms/leap-0.rom'));
await sleep(500);
check('your own ROM file: the lab manual', (await links()) === 'manual/index.html,manual/index.html', await links());
await browser.click('#eject'); await sleep(300);
if (await evaluate(`!document.getElementById('ask').hidden`)) { await browser.click('#ask-yes'); await sleep(300); }
check('and after Eject, the chosen ROM\'s again', await shows('leapnext'), await links());

for (const [name, anchor] of [['leapnext', ''], ['leap-v2', ''], ['leap-v2', '#part3-plot']]) {
  await browser.send('Page.navigate', { url: browser.url.replace(/(index\.html)?$/, `manual/${name}.html${anchor}`) });
  await browser.waitFor(`document.querySelector('nav.toc') !== null && document.readyState === 'complete'`);
  check(`${name}${anchor} opens, with its pictures`, await evaluate(`[...document.images].every((i) => i.naturalWidth > 0) && document.body.scrollWidth <= innerWidth + 1`), await evaluate('document.body.scrollWidth + " / " + innerWidth'));
  await browser.shot(name + anchor.replace('#', '-'));
}
check('no error on any page', browser.pageErrors.length === 0, browser.pageErrors.join(' | '));
browser.close();
done();
